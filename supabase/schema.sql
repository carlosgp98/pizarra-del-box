-- Ejecutar una sola vez en Supabase → SQL Editor.

create table public.perfiles (
  id uuid primary key references auth.users (id) on delete cascade,
  nombre text not null default 'Atleta' check (char_length(nombre) <= 30),
  foto text not null default '' check (char_length(foto) <= 40000),
  aprobado boolean not null default false,
  es_admin boolean not null default false
);
create table public.entrenos (
  id uuid primary key default gen_random_uuid(),
  fecha date not null,
  titulo text not null check (char_length(titulo) <= 100),
  texto text not null check (char_length(texto) <= 5000),
  tiene_foto boolean not null default false,
  puntua text not null default '' check (char_length(puntua) <= 30),
  equipo smallint not null default 1 check (equipo between 1 and 4),
  partes jsonb not null default '[]' check (pg_column_size(partes) <= 4000)
);
create table public.fotos (
  entreno_id uuid primary key references public.entrenos (id) on delete cascade,
  data text not null check (char_length(data) <= 300000)
);
create table public.marcas (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.perfiles (id) on delete cascade,
  tipo text not null check (tipo in ('rm', 'dia', 'asistencia')),
  nombre text not null check (char_length(nombre) <= 100),
  valor text not null check (char_length(valor) <= 400),
  fecha date not null,
  wod uuid references public.entrenos (id) on delete set null,
  puntua text not null default '',
  num numeric,
  rx boolean not null default true,
  equipo uuid[] not null default '{}' check (not (user_id = any (equipo))),
  cap boolean not null default false,
  res jsonb check (pg_column_size(res) <= 8000),
  pesos jsonb not null default '{}' check (pg_column_size(pesos) <= 4000),
  unique (user_id, wod)
);

-- Una asistencia por persona y día
create unique index una_asistencia_al_dia on public.marcas (user_id, fecha) where tipo = 'asistencia';

create function public.activo() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and aprobado)
$$;
create function public.es_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.perfiles where id = auth.uid() and es_admin)
$$;

-- Perfil automático al registrarse
create function public.nuevo_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.perfiles (id, nombre)
  values (new.id, coalesce(nullif(left(new.raw_user_meta_data ->> 'nombre', 30), ''), 'Atleta'));
  return new;
end $$;
create trigger al_registrarse after insert on auth.users
  for each row execute function public.nuevo_perfil();

-- Nadie puede aprobarse ni hacerse admin a sí mismo
create function public.proteger_perfil() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if auth.uid() is not null and not public.es_admin() then
    new.aprobado := old.aprobado;
    new.es_admin := old.es_admin;
  end if;
  return new;
end $$;
create trigger antes_de_editar_perfil before update on public.perfiles
  for each row execute function public.proteger_perfil();

-- Solo el admin elimina usuarios (se borran también su perfil y sus marcas)
create function public.eliminar_usuario(objetivo uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.es_admin() or objetivo = auth.uid() then
    raise exception 'No permitido';
  end if;
  delete from auth.users where id = objetivo;
end $$;
revoke execute on function public.eliminar_usuario(uuid) from public, anon;
grant execute on function public.eliminar_usuario(uuid) to authenticated;

alter table public.perfiles enable row level security;
alter table public.entrenos enable row level security;
alter table public.fotos enable row level security;
alter table public.marcas enable row level security;

revoke all on public.perfiles, public.entrenos, public.fotos, public.marcas from anon, authenticated;
grant select, update on public.perfiles to authenticated;
grant select, insert, update, delete on public.entrenos, public.fotos, public.marcas to authenticated;

create policy "ver perfiles" on public.perfiles for select to authenticated
  using (id = auth.uid() or public.activo());
create policy "editar perfil" on public.perfiles for update to authenticated
  using (id = auth.uid() or public.es_admin());

create policy "ver entrenos" on public.entrenos for select to authenticated using (public.activo());
create policy "crear entrenos" on public.entrenos for insert to authenticated with check (public.es_admin());
create policy "editar entrenos" on public.entrenos for update to authenticated using (public.es_admin());
create policy "borrar entrenos" on public.entrenos for delete to authenticated using (public.es_admin());

create policy "ver fotos" on public.fotos for select to authenticated using (public.activo());
create policy "crear fotos" on public.fotos for insert to authenticated with check (public.es_admin());
create policy "editar fotos" on public.fotos for update to authenticated using (public.es_admin());
create policy "borrar fotos" on public.fotos for delete to authenticated using (public.es_admin());

create policy "ver marcas" on public.marcas for select to authenticated using (public.activo());
create policy "crear marcas" on public.marcas for insert to authenticated
  with check (public.activo() and user_id = auth.uid());
create policy "editar marcas" on public.marcas for update to authenticated
  using (public.activo() and user_id = auth.uid()) with check (user_id = auth.uid());
create policy "borrar marcas" on public.marcas for delete to authenticated
  using ((public.activo() and user_id = auth.uid()) or public.es_admin());

-- DESPUÉS de registrarte en la app, conviértete en admin (cambia el correo):
-- update public.perfiles set es_admin = true, aprobado = true
-- where id = (select id from auth.users where email = 'TU_CORREO');
