-- Correcciones tras las pruebas de RLS y los advisors de Supabase.

-- ---------- Seguridad ----------

-- El supervisor reinicia referencias solo con reiniciar_referencia (que audita); borrar directo, solo el admin.
drop policy "referencias: supervisor y admin borran" on public.referencias;
create policy "referencias: admin borra" on public.referencias for delete to authenticated using ((select public.es_admin()));

-- Las funciones de trigger no se llaman por la API (el trigger no necesita EXECUTE para dispararse).
revoke execute on function public.crear_perfil(), public.proteger_perfil(), public.proteger_evaluacion(),
  public.proteger_empresa(), public.fijar_empresa(), public.auditar() from public, anon, authenticated;

-- Las de apoyo las usan las políticas, que solo aplican a usuarios con sesión.
revoke execute on function public.mi_rol(), public.mi_empresa(), public.es_admin(), public.supervisa(uuid) from public, anon;
grant execute on function public.mi_rol(), public.mi_empresa(), public.es_admin(), public.supervisa(uuid) to authenticated;

-- Dos registros simultáneos con la base vacía no deben quedar ambos como admin.
create or replace function public.crear_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_empresa uuid;
  v_hay_admin boolean;
begin
  perform pg_advisory_xact_lock(hashtext('public.crear_perfil'));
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
revoke execute on function public.crear_perfil() from public, anon, authenticated;

-- ---------- Rendimiento ----------

-- auth.uid() y es_admin() se evalúan una vez por consulta, no por fila.
alter policy "empresas: ver la propia o todas (admin)" on public.empresas
  using ((select public.es_admin()) or id = (select public.mi_empresa()));
alter policy "empresas: admin crea" on public.empresas with check ((select public.es_admin()));
alter policy "empresas: admin borra" on public.empresas using ((select public.es_admin()));

alter policy "perfiles: ver el propio, los de su empresa (supervisor) o todos (admin)" on public.perfiles
  using (id = (select auth.uid()) or public.supervisa(empresa_id));
alter policy "perfiles: editar el propio o admin" on public.perfiles
  using (id = (select auth.uid()) or (select public.es_admin())) with check (id = (select auth.uid()) or (select public.es_admin()));
alter policy "perfiles: admin borra" on public.perfiles using ((select public.es_admin()));

alter policy "evaluaciones: ver las propias o las que supervisa" on public.evaluaciones
  using (usuario_id = (select auth.uid()) or public.supervisa(empresa_id));
alter policy "evaluaciones: cada uno sube las suyas" on public.evaluaciones
  with check (usuario_id = (select auth.uid()) and (select public.mi_rol()) is not null);
alter policy "evaluaciones: admin borra" on public.evaluaciones using ((select public.es_admin()));

alter policy "referencias: ver las propias o las que supervisa" on public.referencias
  using (usuario_id = (select auth.uid()) or public.supervisa(empresa_id));
alter policy "referencias: cada uno sube las suyas" on public.referencias
  with check (usuario_id = (select auth.uid()));
alter policy "referencias: admin edita" on public.referencias using ((select public.es_admin()));

alter policy "controles: ver los propios o los que supervisa" on public.controles
  using (usuario_id = (select auth.uid()) or public.supervisa(empresa_id));
alter policy "controles: admin borra" on public.controles using ((select public.es_admin()));

alter policy "auditoria: solo admin" on public.auditoria using ((select public.es_admin()));

-- Índices para las claves foráneas que no tenían.
create index controles_evaluacion_idx on public.controles (evaluacion_id);
create index controles_supervisor_idx on public.controles (supervisor_id);
create index referencias_empresa_idx on public.referencias (empresa_id);
