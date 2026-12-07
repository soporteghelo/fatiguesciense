-- Pruebas de seguridad (RLS, triggers y rpc) del Test de Fatiga.
-- Ejecutar en Supabase → SQL Editor con la base SIN usuarios (cuenta al primero como admin).
-- No deja nada: al final lanza una excepción que revierte todo; el mensaje de error es el informe.
-- Cada línea: OK / FALLA | prueba (detalle).
do $test$
declare
  ad  uuid := 'a0000000-0000-4000-8000-000000000001';
  sa  uuid := 'a0000000-0000-4000-8000-000000000002';
  ua  uuid := 'a0000000-0000-4000-8000-000000000003';
  ua2 uuid := 'a0000000-0000-4000-8000-000000000004';
  sb  uuid := 'a0000000-0000-4000-8000-000000000005';
  ub  uuid := 'a0000000-0000-4000-8000-000000000006';
  yo text := current_user;
  ea uuid; eb uuid; cb uuid; ca uuid;
  r text[] := '{}';
  n int; n2 int; n3 int; n4 int; n5 int; n6 int; t text; p record;
begin
  if exists (select 1 from auth.users) then
    raise exception 'Hay usuarios en auth.users: estas pruebas suponen que el primero en registrarse será admin.';
  end if;

  -- ===== Registro =====
  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at)
  values ('00000000-0000-0000-0000-000000000000', ad, 'authenticated', 'authenticated', 't.admin@x.pe', '{"nombre":"Admin"}', '{}', now(), now());

  -- admin crea empresas (por RLS)
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  insert into public.empresas (nombre, codigo) values ('Emp A', 'EMP-A') returning id into ea;
  insert into public.empresas (nombre, codigo) values ('Emp B', 'EMP-B') returning id into eb;
  perform set_config('role', yo, true); perform set_config('request.jwt.claims', '', true);

  insert into auth.users (instance_id, id, aud, role, email, raw_user_meta_data, raw_app_meta_data, created_at, updated_at) values
   ('00000000-0000-0000-0000-000000000000', sa,  'authenticated', 'authenticated', 't.supa@x.pe',  '{"nombre":"Sup A","codigo_empresa":" emp-a "}', '{}', now(), now()),
   ('00000000-0000-0000-0000-000000000000', ua,  'authenticated', 'authenticated', 't.usra@x.pe',  '{"nombre":"Usr A","codigo_empresa":"EMP-A","dni":"11111111"}', '{}', now(), now()),
   ('00000000-0000-0000-0000-000000000000', ua2, 'authenticated', 'authenticated', 't.usra2@x.pe', '{"nombre":"Usr A2","codigo_empresa":"EMP-A"}', '{}', now(), now()),
   ('00000000-0000-0000-0000-000000000000', sb,  'authenticated', 'authenticated', 't.supb@x.pe',  '{"nombre":"Sup B","codigo_empresa":"EMP-B"}', '{}', now(), now()),
   ('00000000-0000-0000-0000-000000000000', ub,  'authenticated', 'authenticated', 't.usrb@x.pe',  '{"nombre":"Usr B","codigo_empresa":"EMP-B","dni":"33333333"}', '{}', now(), now());

  select rol::text into t from public.perfiles where id = ad;
  r := r || (case when t = 'admin' then 'OK' else 'FALLA' end || ' | registro: primer usuario = admin (' || t || ')');
  select count(*) into n from public.perfiles where rol = 'usuario' and id in (sa, ua, ua2, sb, ub);
  r := r || (case when n = 5 then 'OK' else 'FALLA' end || ' | registro: siguientes = usuario (' || n || '/5)');
  select count(*) into n from public.perfiles where (id in (sa, ua, ua2) and empresa_id = ea) or (id in (sb, ub) and empresa_id = eb);
  r := r || (case when n = 5 then 'OK' else 'FALLA' end || ' | registro: código asigna empresa, incluso " emp-a " (' || n || '/5)');
  select count(*) into n from public.perfiles where id = ad and empresa_id is null;
  r := r || (case when n = 1 then 'OK' else 'FALLA' end || ' | registro: sin código = sin empresa');

  -- admin asigna rol supervisor
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  update public.perfiles set rol = 'supervisor' where id in (sa, sb);
  get diagnostics n = row_count;
  r := r || (case when n = 2 then 'OK' else 'FALLA' end || ' | admin: asigna rol supervisor (' || n || ' filas)');

  -- ===== Datos: cada usuario sube lo suyo =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  insert into public.evaluaciones (id, usuario_id, empresa_id, fecha, nivel, datos) values ('ev-ua', ua, eb, now(), 0, '{}');
  insert into public.referencias (id, usuario_id, fecha, sesion) values ('ref-ua', ua, now(), '{}');
  -- reenvío como la app (upsert con ignoreDuplicates)
  insert into public.evaluaciones (id, usuario_id, fecha, nivel, datos) values ('ev-ua', ua, now(), 2, '{}') on conflict (id) do nothing;
  r := r || text 'OK | usuario: sube su evaluación y referencia; el reenvío (ON CONFLICT DO NOTHING) no falla';
  begin
    insert into public.evaluaciones (id, usuario_id, fecha, nivel, datos) values ('ev-falsa', ua2, now(), 0, '{}');
    r := r || text 'FALLA | usuario: insertar evaluación a nombre de otro (no dio error)';
  exception when others then r := r || ('OK | usuario: insertar evaluación a nombre de otro → ' || sqlerrm); end;
  begin
    insert into public.referencias (id, usuario_id, fecha, sesion) values ('ref-falsa', ua2, now(), '{}');
    r := r || text 'FALLA | usuario: insertar referencia a nombre de otro (no dio error)';
  exception when others then r := r || ('OK | usuario: insertar referencia a nombre de otro → ' || sqlerrm); end;
  begin
    insert into public.controles (usuario_id, tipo) values (ua, 'descanso');
    r := r || text 'FALLA | usuario: crear control (no dio error)';
  exception when others then r := r || ('OK | usuario: crear control → ' || sqlerrm); end;

  perform set_config('request.jwt.claims', json_build_object('sub', ua2, 'role', 'authenticated')::text, true);
  insert into public.evaluaciones (id, usuario_id, fecha, nivel, datos) values ('ev-ua2', ua2, now(), 1, '{}');
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  insert into public.evaluaciones (id, usuario_id, fecha, nivel, datos) values ('ev-ub', ub, now(), 2, '{}');
  insert into public.referencias (id, usuario_id, fecha, sesion) values ('ref-ub', ub, now(), '{}');

  perform set_config('role', yo, true);
  select empresa_id::text into t from public.evaluaciones where id = 'ev-ua';
  r := r || (case when t = ea::text then 'OK' else 'FALLA' end || ' | usuario: un empresa_id falso se corrige a la suya');
  select nivel::text into t from public.evaluaciones where id = 'ev-ua';
  r := r || (case when t = '0' then 'OK' else 'FALLA' end || ' | usuario: el reenvío no sobrescribe la evaluación');
  perform set_config('role', 'authenticated', true);

  -- ===== Supervisores crean controles =====
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  insert into public.controles (usuario_id, evaluacion_id, tipo, detalle, empresa_id) values (ua, 'ev-ua', 'descanso', 'test', eb) returning id into ca;
  r := r || text 'OK | supervisor: crea control de su empresa';
  begin
    insert into public.controles (usuario_id, tipo, empresa_id) values (ub, 'descanso', ea);
    r := r || text 'FALLA | supervisor: crea control de otra empresa (no dio error, aun mandando su empresa_id)';
  exception when others then r := r || ('OK | supervisor: crear control de otra empresa → ' || sqlerrm); end;
  perform set_config('request.jwt.claims', json_build_object('sub', sb, 'role', 'authenticated')::text, true);
  insert into public.controles (usuario_id, tipo) values (ub, 'pausas') returning id into cb;

  perform set_config('role', yo, true);
  select (supervisor_id = sa and empresa_id = ea)::text into t from public.controles where id = ca;
  r := r || (case when t = 'true' then 'OK' else 'FALLA' end || ' | supervisor: el control queda con su supervisor_id y la empresa del trabajador');
  perform set_config('role', 'authenticated', true);

  -- ===== Usuario: visibilidad y cambios prohibidos =====
  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  select count(*) into n  from public.evaluaciones;
  select count(*) into n2 from public.referencias;
  select count(*) into n3 from public.controles;
  select count(*) into n4 from public.perfiles;
  select count(*) into n5 from public.empresas;
  select count(*) into n6 from public.auditoria;
  r := r || (case when (n, n2, n3, n4, n5, n6) = (1, 1, 1, 1, 1, 0) then 'OK' else 'FALLA' end
    || format(' | usuario: ve solo lo suyo (eval %s, ref %s, ctrl %s, perfiles %s, empresas %s, auditoría %s; esperado 1,1,1,1,1,0)', n, n2, n3, n4, n5, n6));

  update public.perfiles set rol = 'admin', empresa_id = eb, activo = false, dni = '99999999', referencia_desde = now(), email = 'x@x', nombre = 'Usr A editado' where id = ua;
  perform set_config('role', yo, true);
  select * into p from public.perfiles where id = ua;
  r := r || (case when p.rol = 'usuario' and p.empresa_id = ea and p.activo and p.dni = '11111111' and p.referencia_desde is null and p.email = 't.usra@x.pe' then 'OK' else 'FALLA' end
    || format(' | usuario: no cambia su rol/empresa/estado/DNI fijado/email (rol %s, activo %s, dni %s)', p.rol, p.activo, p.dni));
  r := r || (case when p.nombre = 'Usr A editado' then 'OK' else 'FALLA' end || ' | usuario: sí edita su nombre');
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', json_build_object('sub', ua2, 'role', 'authenticated')::text, true);
  update public.perfiles set dni = '22222222', bienvenida_vista = true where id = ua2;
  perform set_config('role', yo, true);
  select dni || '/' || bienvenida_vista into t from public.perfiles where id = ua2;
  r := r || (case when t = '22222222/true' then 'OK' else 'FALLA' end || ' | usuario: fija su DNI si estaba vacío y marca la bienvenida (' || t || ')');
  perform set_config('role', 'authenticated', true);

  perform set_config('request.jwt.claims', json_build_object('sub', ua, 'role', 'authenticated')::text, true);
  update public.perfiles set nombre = 'hack' where id = ua2; get diagnostics n = row_count;
  update public.evaluaciones set nivel = 0, nota = 'yo' where id = 'ev-ua'; get diagnostics n2 = row_count;
  update public.controles set estado = 'cerrado' where id = ca; get diagnostics n3 = row_count;
  update public.empresas set ajustes = '{"x":1}' where id = ea; get diagnostics n4 = row_count;
  delete from public.evaluaciones where id = 'ev-ua'; get diagnostics n5 = row_count;
  delete from public.referencias where id = 'ref-ua'; get diagnostics n6 = row_count;
  r := r || (case when (n, n2, n3, n4, n5, n6) = (0, 0, 0, 0, 0, 0) then 'OK' else 'FALLA' end
    || format(' | usuario: no edita perfil ajeno, evaluación, control ni empresa, ni borra (filas %s,%s,%s,%s,%s,%s)', n, n2, n3, n4, n5, n6));
  begin
    perform public.reiniciar_referencia(ua);
    r := r || text 'FALLA | usuario: rpc reiniciar_referencia (no dio error)';
  exception when others then r := r || ('OK | usuario: rpc reiniciar_referencia → ' || sqlerrm); end;
  begin
    insert into public.auditoria (tabla, registro, accion) values ('x', 'x', 'x');
    r := r || text 'FALLA | usuario: escribe en auditoría (no dio error)';
  exception when others then r := r || ('OK | usuario: escribir en auditoría → ' || sqlerrm); end;

  -- ===== Supervisor A =====
  perform set_config('request.jwt.claims', json_build_object('sub', sa, 'role', 'authenticated')::text, true);
  select count(*) into n  from public.perfiles;
  select count(*) into n2 from public.evaluaciones;
  select count(*) into n3 from public.referencias;
  select count(*) into n4 from public.controles;
  select count(*) into n5 from public.empresas;
  select count(*) into n6 from public.auditoria;
  r := r || (case when (n, n2, n3, n4, n5, n6) = (3, 2, 1, 1, 1, 0) then 'OK' else 'FALLA' end
    || format(' | supervisor: ve solo su empresa (perfiles %s, eval %s, ref %s, ctrl %s, empresas %s, auditoría %s; esperado 3,2,1,1,1,0)', n, n2, n3, n4, n5, n6));

  update public.evaluaciones set nota = 'Conversado con el trabajador', nivel = 2, kss = 9, usuario_id = ua2, datos = '{"x":1}' where id = 'ev-ua';
  perform set_config('role', yo, true);
  select nota || '|' || nivel || '|' || coalesce(kss::text, 'null') || '|' || (usuario_id = ua) || '|' || datos::text into t from public.evaluaciones where id = 'ev-ua';
  r := r || (case when t = 'Conversado con el trabajador|0|null|true|{}' then 'OK' else 'FALLA' end || ' | supervisor: anota la nota pero no cambia nivel, kss, usuario ni datos (' || t || ')');
  perform set_config('role', 'authenticated', true);

  update public.evaluaciones set nota = 'x' where id = 'ev-ub'; get diagnostics n = row_count;
  update public.controles set estado = 'cerrado' where id = cb; get diagnostics n2 = row_count;
  update public.empresas set ajustes = '{"x":1}' where id = eb; get diagnostics n3 = row_count;
  update public.perfiles set referencia_desde = now(), rol = 'admin' where id = ua; get diagnostics n4 = row_count;
  delete from public.evaluaciones where id = 'ev-ua'; get diagnostics n5 = row_count;
  delete from public.controles where id = ca; get diagnostics n6 = row_count;
  r := r || (case when (n, n2, n3, n4, n5, n6) = (0, 0, 0, 0, 0, 0) then 'OK' else 'FALLA' end
    || format(' | supervisor: no toca otra empresa, no edita perfiles directo, no borra (filas %s,%s,%s,%s,%s,%s)', n, n2, n3, n4, n5, n6));
  delete from public.referencias where id = 'ref-ua'; get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FALLA' end || ' | supervisor: no borra referencias directo, solo con el rpc (filas ' || n || ')');

  begin
    update public.controles set estado = 'cerrado', cerrado_en = now(), usuario_id = ub where id = ca; get diagnostics n = row_count;
    r := r || (case when n = 0 then 'OK' else 'FALLA' end || ' | supervisor: no pasa un control a un trabajador de otra empresa (filas ' || n || ')');
  exception when others then r := r || ('OK | supervisor: pasar un control a un trabajador de otra empresa → ' || sqlerrm); end;
  update public.controles set estado = 'cerrado', cerrado_en = now() where id = ca; get diagnostics n = row_count;
  r := r || (case when n = 1 then 'OK' else 'FALLA' end || ' | supervisor: cierra un control de su empresa');

  update public.empresas set ajustes = '{"latencia":80}', nombre = 'Hack', codigo = 'HACK' where id = ea;
  perform set_config('role', yo, true);
  select nombre || '|' || codigo || '|' || ajustes::text into t from public.empresas where id = ea;
  r := r || (case when t = 'Emp A|EMP-A|{"latencia": 80}' then 'OK' else 'FALLA' end || ' | supervisor: edita solo los ajustes de su empresa (' || t || ')');
  perform set_config('role', 'authenticated', true);
  begin
    insert into public.empresas (nombre, codigo) values ('Nueva', 'NUEVA');
    r := r || text 'FALLA | supervisor: crea empresa (no dio error)';
  exception when others then r := r || ('OK | supervisor: crear empresa → ' || sqlerrm); end;
  update public.perfiles set rol = 'admin', empresa_id = eb where id = sa;
  perform set_config('role', yo, true);
  select rol::text || '|' || (empresa_id = ea) into t from public.perfiles where id = sa;
  r := r || (case when t = 'supervisor|true' then 'OK' else 'FALLA' end || ' | supervisor: no se sube a admin ni cambia de empresa (' || t || ')');
  perform set_config('role', 'authenticated', true);

  begin
    perform public.reiniciar_referencia(ub);
    r := r || text 'FALLA | supervisor: rpc reiniciar_referencia de otra empresa (no dio error)';
  exception when others then r := r || ('OK | supervisor: rpc reiniciar_referencia de otra empresa → ' || sqlerrm); end;
  perform public.reiniciar_referencia(ua);
  perform set_config('role', yo, true);
  select (referencia_desde is not null)::text || '|' || (select count(*) from public.referencias where usuario_id = ua) || '|' || rol::text into t from public.perfiles where id = ua;
  r := r || (case when t = 'true|0|usuario' then 'OK' else 'FALLA' end || ' | supervisor: rpc reiniciar_referencia de su empresa: fija la fecha y borra refs (' || t || ')');
  select count(*) into n from public.auditoria where accion = 'reiniciar_referencia' and usuario_id = sa;
  r := r || (case when n = 1 then 'OK' else 'FALLA' end || ' | auditoría: registra el reinicio con el supervisor');
  perform set_config('role', 'authenticated', true);
  update public.perfiles set nombre = 'tras reinicio' where id = ua; get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FALLA' end || ' | supervisor: después del rpc sigue sin poder editar perfiles (filas ' || n || ')');

  -- ===== Admin =====
  perform set_config('request.jwt.claims', json_build_object('sub', ad, 'role', 'authenticated')::text, true);
  select count(*) into n  from public.perfiles;
  select count(*) into n2 from public.evaluaciones;
  select count(*) into n3 from public.referencias;
  select count(*) into n4 from public.controles;
  select count(*) into n5 from public.empresas;
  select count(*) into n6 from public.auditoria;
  r := r || (case when (n, n2, n3, n4, n5) = (6, 3, 1, 2, 2) and n6 > 0 then 'OK' else 'FALLA' end
    || format(' | admin: ve todo (perfiles %s, eval %s, ref %s, ctrl %s, empresas %s, auditoría %s)', n, n2, n3, n4, n5, n6));
  update public.evaluaciones set nivel = 1, nota = 'revisado admin' where id = 'ev-ub'; get diagnostics n = row_count;
  update public.perfiles set cargo = 'Operador', dni = '33333334', activo = false where id = ub; get diagnostics n2 = row_count;
  update public.empresas set nombre = 'Emp B2', ajustes = '{"y":1}' where id = eb; get diagnostics n3 = row_count;
  update public.controles set detalle = 'editado admin' where id = cb; get diagnostics n4 = row_count;
  update public.referencias set sesion = '{"z":1}' where id = 'ref-ub'; get diagnostics n5 = row_count;
  r := r || (case when (n, n2, n3, n4, n5) = (1, 1, 1, 1, 1) then 'OK' else 'FALLA' end
    || format(' | admin: edita evaluación, perfil, empresa, control y referencia (filas %s,%s,%s,%s,%s)', n, n2, n3, n4, n5));
  perform set_config('role', yo, true);
  select e.nivel || '|' || p2.dni || '|' || p2.activo into t from public.evaluaciones e, public.perfiles p2 where e.id = 'ev-ub' and p2.id = ub;
  r := r || (case when t = '1|33333334|false' then 'OK' else 'FALLA' end || ' | admin: los cambios se aplican (' || t || ')');
  select count(distinct tabla) into n from public.auditoria where usuario_id = ad and accion = 'update' and tabla in ('evaluaciones', 'perfiles', 'empresas', 'controles');
  r := r || (case when n = 4 then 'OK' else 'FALLA' end || ' | auditoría: los cambios del admin quedan con su usuario (' || n || '/4 tablas)');
  select string_agg(distinct tabla || ':' || accion, ', ') into t from public.auditoria;
  r := r || ('INFO | auditoría contiene: ' || t);
  perform set_config('role', 'authenticated', true);
  delete from public.controles where id = cb; get diagnostics n = row_count;
  delete from public.evaluaciones where id = 'ev-ua2'; get diagnostics n2 = row_count;
  r := r || (case when (n, n2) = (1, 1) then 'OK' else 'FALLA' end || ' | admin: borra control y evaluación');

  -- usuario desactivado
  perform set_config('request.jwt.claims', json_build_object('sub', ub, 'role', 'authenticated')::text, true);
  begin
    insert into public.evaluaciones (id, usuario_id, fecha, nivel, datos) values ('ev-ub-2', ub, now(), 0, '{}');
    r := r || text 'FALLA | usuario desactivado: sube evaluación (no dio error)';
  exception when others then r := r || ('OK | usuario desactivado: no sube evaluaciones → ' || sqlerrm); end;

  -- ===== anon =====
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  perform set_config('role', 'anon', true);
  select count(*) into n  from public.perfiles;
  select count(*) into n2 from public.evaluaciones;
  select count(*) into n3 from public.referencias;
  select count(*) into n4 from public.controles;
  select count(*) into n5 from public.empresas;
  select count(*) into n6 from public.auditoria;
  r := r || (case when (n, n2, n3, n4, n5, n6) = (0, 0, 0, 0, 0, 0) then 'OK' else 'FALLA' end || format(' | anon: no lee nada (%s,%s,%s,%s,%s,%s)', n, n2, n3, n4, n5, n6));
  begin
    perform public.reiniciar_referencia(ua);
    r := r || text 'FALLA | anon: rpc reiniciar_referencia (no dio error)';
  exception when others then r := r || ('OK | anon: rpc reiniciar_referencia → ' || sqlerrm); end;
  begin
    insert into public.empresas (nombre, codigo) values ('anon', 'ANON');
    r := r || text 'FALLA | anon: inserta empresa (no dio error)';
  exception when others then r := r || ('OK | anon: insertar empresa → ' || sqlerrm); end;
  update public.perfiles set rol = 'admin'; get diagnostics n = row_count;
  r := r || (case when n = 0 then 'OK' else 'FALLA' end || ' | anon: no actualiza perfiles (filas ' || n || ')');

  raise exception E'RESULTADOS (todo revertido)\n%', array_to_string(r, E'\n');
end
$test$;
