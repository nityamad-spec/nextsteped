create or replace function public.path_environment_choices(_path_id uuid)
returns table(id uuid, module_id uuid, title text, description text, access_type text, template_title text, template_slug text, template_category text)
language sql stable security definer set search_path = public as $$
  select e.id, e.module_id, coalesce(e.custom_title, t.title), e.custom_description, e.access_type, t.title, t.slug, t.category
  from configured_environments e join global_environment_templates t on t.id = e.template_id
  where e.learning_path_id = _path_id and e.course_id is null and e.is_enabled and t.is_active
    and (is_admin(auth.uid()) or is_learning_path_teacher(_path_id, auth.uid()))
  order by e.position;
$$;
revoke execute on function public.path_environment_choices(uuid) from public, anon;
grant execute on function public.path_environment_choices(uuid) to authenticated, service_role;