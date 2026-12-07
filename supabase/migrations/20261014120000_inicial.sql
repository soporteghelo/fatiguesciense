-- Test de Fatiga: base de datos en Supabase.
--
-- Roles:
--   usuario     hace sus evaluaciones y ve su propio seguimiento.
--   supervisor  ve y hace seguimiento a los trabajadores de su empresa, registra controles,
--               anota evaluaciones, reinicia referencias y ajusta los umbrales de su empresa.
--   admin       ve y edita todo: usuarios, supervisores, empresas, evaluaciones y controles.
--
-- El primer usuario que se registra queda como admin (para la puesta en marcha); los siguientes, usuario.
-- La seguridad está en la base (RLS): la app solo muestra lo que cada rol puede leer.

-- ---------- Tipos ----------
create type public.rol as enum ('usuario', 'supervisor', 'admin');
create type public.tipo_control as enum ('descanso', 'reasignacion', 'acompanamiento', 'pausas', 'reevaluacion', 'retiro', 'otro');

-- ---------- Tablas ----------
create table public.empresas (
  id uuid primary key default gen_random_uuid(),
  nombre text not null unique,
  codigo text not null unique check (codigo ~ '^[A-Z0-9-]{3,20}$'), -- lo da el supervisor para registrarse
  ajustes jsonb, -- umbrales y parámetros del PVT para toda la empresa (null = valores recomendados)
  creado_en timestamptz not null default now()
);

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  nombre text not null default '',
  dni text unique,
  rol public.rol not null default 'usuario',
  empresa_id uuid references public.empresas (id) on delete set null,
  cargo text not null default '',
  area text not null default '',
  activo boolean not null default true,
  bienvenida_vista boolean not null default false,
  referencia_desde timestamptz, -- reinicio de la referencia personal
  creado_en timestamptz not null default now(),
  actualizado_en timestamptz not null default now()
);
create index perfiles_empresa_idx on public.perfiles (empresa_id);

create table public.evaluaciones (
  id text primary key, -- id generado en el celular (permite reenviar sin duplicar)
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  empresa_id uuid references public.empresas (id) on delete set null,
  fecha timestamptz not null,
  nivel smallint not null check (nivel between 0 and 2), -- 0 verde, 1 ámbar, 2 rojo
  tarea_critica boolean not null default false,
  kss smallint,
  sueno24 real,
  sueno48 real,
  pvt_mediana real,
  pvt_velocidad real,
  pvt_vs_referencia real, -- % de cambio de velocidad frente a la referencia personal
  perclos real,
  familiarizacion boolean not null default false,
  datos jsonb not null, -- evaluación completa
  nota text, -- observación del supervisor o del admin
  creado_en timestamptz not null default now()
);
create index evaluaciones_usuario_idx on public.evaluaciones (usuario_id, fecha desc);
create index evaluaciones_empresa_idx on public.evaluaciones (empresa_id, fecha desc);

-- Sesiones que forman la referencia personal: en la nube sirve en cualquier celular.
create table public.referencias (
  id text primary key, -- id de la evaluación
  usuario_id uuid not null references public.perfiles (id) on delete cascade,
  empresa_id uuid references public.empresas (id) on delete set null,
  fecha timestamptz not null,
  sesion jsonb not null
);
create index referencias_usuario_idx on public.referencias (usuario_id, fecha desc);

-- Controles aplicados ante un resultado ámbar o rojo (o por seguimiento).
create table public.controles (
  id uuid primary key default gen_random_uuid(),
  evaluacion_id text references public.evaluaciones (id) on delete cascade,
  usuario_id uuid not null references public.perfiles (id) on delete cascade, -- trabajador
  supervisor_id uuid references public.perfiles (id) on delete set null default auth.uid(),
  empresa_id uuid references public.empresas (id) on delete set null,
  tipo public.tipo_control not null,
  detalle text not null default '',
  estado text not null default 'abierto' check (estado in ('abierto', 'cerrado')),
  reevaluar_en timestamptz,
  creado_en timestamptz not null default now(),
  cerrado_en timestamptz
);
create index controles_empresa_idx on public.controles (empresa_id, estado, creado_en desc);
create index controles_usuario_idx on public.controles (usuario_id, creado_en desc);

create table public.auditoria (
  id bigint generated always as identity primary key,
  tabla text not null,
  registro text not null,
  accion text not null,
  usuario_id uuid default auth.uid(),
  antes jsonb,
  despues jsonb,
  fecha timestamptz not null default now()
);
create index auditoria_fecha_idx on public.auditoria (fecha desc);

-- ---------- Funciones de apoyo (security definer: evitan recursión en las políticas) ----------
create function public.mi_rol() returns public.rol
language sql stable security definer set search_path = '' as $$
  select rol from public.perfiles where id = auth.uid() and activo
$$;

create function public.mi_empresa() returns uuid
language sql stable security definer set search_path = '' as $$
  select empresa_id from public.perfiles where id = auth.uid()
$$;

create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(public.mi_rol() = 'admin', false)
$$;

/** El usuario actual supervisa esa empresa (admin supervisa todas). */
create function public.supervisa(empresa uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select public.es_admin() or (public.mi_rol() = 'supervisor' and empresa is not null and empresa = public.mi_empresa())
$$;

-- ---------- Alta automática del perfil al registrarse ----------
create function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_hay_admin boolean;
begin
  select id into v_empresa from public.empresas where codigo = upper(trim(new.raw_user_meta_data ->> 'codigo_empresa'));
  select exists (select 1 from public.perfiles where rol = 'admin') into v_hay_admin;
  insert into public.perfiles (id, email, nombre, dni, empresa_id, cargo, area, rol)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'nombre', ''),
    nullif(upper(trim(new.raw_user_meta_data ->> 'dni')), ''),
    v_empresa,
    coalesce(new.raw_user_meta_data ->> 'cargo', ''),
    coalesce(new.raw_user_meta_data ->> 'area', ''),
    case when v_hay_admin then 'usuario'::public.rol else 'admin'::public.rol end
  );
  return new;
end $$;

create trigger al_registrarse after insert on auth.users
for each row execute function public.crear_perfil();

-- ---------- Protección de columnas ----------
-- Cada uno edita solo lo que le corresponde; el admin (y el SQL editor) edita todo.
create function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.actualizado_en := now();
  if auth.uid() is null or public.es_admin() or current_setting('app.reinicio', true) = 'si' then return new; end if;
  if auth.uid() = old.id then
    -- El propio usuario: datos personales y la bienvenida. No su rol, empresa ni estado.
    new.rol := old.rol;
    new.empresa_id := old.empresa_id;
    new.activo := old.activo;
    new.referencia_desde := old.referencia_desde;
    new.email := old.email;
    if old.dni is not null then new.dni := old.dni; end if; -- el DNI lo corrige solo el admin
  else
    new := old; -- nadie más edita perfiles ajenos (el supervisor reinicia la referencia con reiniciar_referencia)
  end if;
  return new;
end $$;
create trigger proteger_perfil before update on public.perfiles
for each row execute function public.proteger_perfil();

-- El supervisor solo cambia referencia_desde, y solo a través de esta función.
create function public.reiniciar_referencia(p_usuario uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare v_empresa uuid;
begin
  select empresa_id into v_empresa from public.perfiles where id = p_usuario;
  if not public.supervisa(v_empresa) then raise exception 'Sin permiso para reiniciar esta referencia'; end if;
  perform set_config('app.reinicio', 'si', true); -- solo dentro de esta transacción
  update public.perfiles set referencia_desde = now() where id = p_usuario;
  delete from public.referencias where usuario_id = p_usuario;
  insert into public.auditoria (tabla, registro, accion, despues) values ('perfiles', p_usuario::text, 'reiniciar_referencia', jsonb_build_object('referencia_desde', now()));
end $$;

-- Empresa de evaluaciones, referencias y controles: siempre la del trabajador (no la que mande el cliente).
create function public.fijar_empresa() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' or not public.es_admin() then
    new.empresa_id := (select empresa_id from public.perfiles where id = new.usuario_id);
  end if;
  return new;
end $$;
create trigger fijar_empresa before insert or update on public.evaluaciones for each row execute function public.fijar_empresa();
create trigger fijar_empresa before insert or update on public.referencias for each row execute function public.fijar_empresa();
create trigger fijar_empresa before insert or update on public.controles for each row execute function public.fijar_empresa();

-- El supervisor solo puede anotar una evaluación; los resultados los cambia solo el admin.
create function public.proteger_evaluacion() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_nota text;
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  v_nota := new.nota;
  new := old;
  new.nota := v_nota;
  return new;
end $$;
create trigger proteger_evaluacion before update on public.evaluaciones
for each row execute function public.proteger_evaluacion();

-- El supervisor solo puede cambiar los ajustes de su empresa.
create function public.proteger_empresa() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ajustes jsonb;
begin
  if auth.uid() is null or public.es_admin() then return new; end if;
  v_ajustes := new.ajustes;
  new := old;
  new.ajustes := v_ajustes;
  return new;
end $$;
create trigger proteger_empresa before update on public.empresas
for each row execute function public.proteger_empresa();

-- ---------- Auditoría de cambios ----------
create function public.auditar() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.auditoria (tabla, registro, accion, antes, despues)
  values (
    tg_table_name,
    coalesce((to_jsonb(new) ->> 'id'), (to_jsonb(old) ->> 'id')),
    lower(tg_op),
    case when tg_op <> 'INSERT' then to_jsonb(old) end,
    case when tg_op <> 'DELETE' then to_jsonb(new) end
  );
  return coalesce(new, old);
end $$;
create trigger auditar after update or delete on public.perfiles for each row execute function public.auditar();
create trigger auditar after update or delete on public.evaluaciones for each row execute function public.auditar();
create trigger auditar after insert or update or delete on public.empresas for each row execute function public.auditar();
create trigger auditar after insert or update or delete on public.controles for each row execute function public.auditar();

-- ---------- Seguridad por filas (RLS) ----------
alter table public.empresas enable row level security;
alter table public.perfiles enable row level security;
alter table public.evaluaciones enable row level security;
alter table public.referencias enable row level security;
alter table public.controles enable row level security;
alter table public.auditoria enable row level security;

-- empresas
create policy "empresas: ver la propia o todas (admin)" on public.empresas for select to authenticated
  using (public.es_admin() or id = public.mi_empresa());
create policy "empresas: admin crea" on public.empresas for insert to authenticated with check (public.es_admin());
create policy "empresas: supervisor y admin editan" on public.empresas for update to authenticated
  using (public.supervisa(id)) with check (public.supervisa(id));
create policy "empresas: admin borra" on public.empresas for delete to authenticated using (public.es_admin());

-- perfiles
create policy "perfiles: ver el propio, los de su empresa (supervisor) o todos (admin)" on public.perfiles for select to authenticated
  using (id = auth.uid() or public.supervisa(empresa_id));
create policy "perfiles: editar el propio o admin" on public.perfiles for update to authenticated
  using (id = auth.uid() or public.es_admin()) with check (id = auth.uid() or public.es_admin());
create policy "perfiles: admin borra" on public.perfiles for delete to authenticated using (public.es_admin());

-- evaluaciones
create policy "evaluaciones: ver las propias o las que supervisa" on public.evaluaciones for select to authenticated
  using (usuario_id = auth.uid() or public.supervisa(empresa_id));
create policy "evaluaciones: cada uno sube las suyas" on public.evaluaciones for insert to authenticated
  with check (usuario_id = auth.uid() and coalesce(public.mi_rol() is not null, false));
create policy "evaluaciones: supervisor anota, admin edita" on public.evaluaciones for update to authenticated
  using (public.supervisa(empresa_id)) with check (public.supervisa(empresa_id));
create policy "evaluaciones: admin borra" on public.evaluaciones for delete to authenticated using (public.es_admin());

-- referencias
create policy "referencias: ver las propias o las que supervisa" on public.referencias for select to authenticated
  using (usuario_id = auth.uid() or public.supervisa(empresa_id));
create policy "referencias: cada uno sube las suyas" on public.referencias for insert to authenticated
  with check (usuario_id = auth.uid());
create policy "referencias: admin edita" on public.referencias for update to authenticated using (public.es_admin());
create policy "referencias: supervisor y admin borran" on public.referencias for delete to authenticated using (public.supervisa(empresa_id));

-- controles
create policy "controles: ver los propios o los que supervisa" on public.controles for select to authenticated
  using (usuario_id = auth.uid() or public.supervisa(empresa_id));
create policy "controles: supervisor registra" on public.controles for insert to authenticated
  with check (public.supervisa(empresa_id));
create policy "controles: supervisor actualiza" on public.controles for update to authenticated
  using (public.supervisa(empresa_id)) with check (public.supervisa(empresa_id));
create policy "controles: admin borra" on public.controles for delete to authenticated using (public.es_admin());

-- auditoría
create policy "auditoria: solo admin" on public.auditoria for select to authenticated using (public.es_admin());

-- Las funciones de apoyo no deben llamarse sin sesión.
revoke execute on function public.reiniciar_referencia(uuid) from anon, public;
grant execute on function public.reiniciar_referencia(uuid) to authenticated;
