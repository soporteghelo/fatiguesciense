-- Rendimiento de lectura bajo carga (hallado con tools/carga).
--
-- Las políticas de lectura usaban public.supervisa(empresa_id): como recibe la columna, Postgres
-- la ejecuta UNA VEZ POR FILA (y adentro consulta perfiles 3 veces). El panel del supervisor
-- (60 días) tardaba ~1 s con solo 5 800 evaluaciones y crece con el historial; con varios
-- supervisores y trabajadores a la vez agotaba las conexiones y la API respondía 504.
--
-- Misma regla, escrita para que cada función se evalúe una sola vez por consulta (initplan) y
-- Postgres pueda usar los índices (usuario_id, fecha) y (empresa_id, fecha):
--   propio  OR  admin  OR  (supervisor AND empresa = la suya)
-- Equivale a supervisa(): si empresa_id es null, "empresa_id = mi_empresa()" no es verdadero.

alter policy "evaluaciones: ver las propias o las que supervisa" on public.evaluaciones
  using (usuario_id = (select auth.uid()) or (select public.es_admin())
         or ((select public.mi_rol()) = 'supervisor' and empresa_id = (select public.mi_empresa())));

alter policy "referencias: ver las propias o las que supervisa" on public.referencias
  using (usuario_id = (select auth.uid()) or (select public.es_admin())
         or ((select public.mi_rol()) = 'supervisor' and empresa_id = (select public.mi_empresa())));

alter policy "controles: ver los propios o los que supervisa" on public.controles
  using (usuario_id = (select auth.uid()) or (select public.es_admin())
         or ((select public.mi_rol()) = 'supervisor' and empresa_id = (select public.mi_empresa())));

alter policy "perfiles: ver el propio, los de su empresa (supervisor) o todos (admin)" on public.perfiles
  using (id = (select auth.uid()) or (select public.es_admin())
         or ((select public.mi_rol()) = 'supervisor' and empresa_id = (select public.mi_empresa())));

-- El panel filtra por fecha sin empresa (la pone RLS): índice para "las últimas N" de todas, admin.
create index if not exists evaluaciones_fecha_idx on public.evaluaciones (fecha desc);
