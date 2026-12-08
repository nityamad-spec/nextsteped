UPDATE public.learning_path_type_steps s SET sort_order = s.sort_order + 100
FROM public.learning_path_types t WHERE t.id = s.type_id AND t.code = 'employment';

INSERT INTO public.learning_path_type_steps(type_id, step_key, display_name, description, sort_order, scope, is_required)
SELECT t.id, v.k, v.n, v.d, v.o, 'path', v.r FROM public.learning_path_types t,
(VALUES ('diagnostic','Diagnostic','Baseline question bank and assessment draft',3,true),
        ('academic_profile','Student Academic Profile','Marks, technical skills and certifications students submit after the diagnostic',4,false)) v(k,n,d,o,r)
WHERE t.code = 'employment'
ON CONFLICT (type_id, step_key) DO NOTHING;

UPDATE public.learning_path_type_steps s SET sort_order = CASE s.step_key
  WHEN 'modules_and_units' THEN 1 WHEN 'lesson_plan' THEN 2 WHEN 'diagnostic' THEN 3 WHEN 'academic_profile' THEN 4
  WHEN 'job_listings' THEN 5 WHEN 'capstone_project' THEN 6 WHEN 'communication' THEN 7 WHEN 'enrollment' THEN 8 ELSE s.sort_order END
FROM public.learning_path_types t WHERE t.id = s.type_id AND t.code = 'employment';

CREATE TRIGGER learning_path_academic_profile_settings_employment_only BEFORE INSERT OR UPDATE OF learning_path_id ON public.learning_path_academic_profile_settings FOR EACH ROW EXECUTE FUNCTION public.lp_require_employment();
CREATE TRIGGER learning_path_academic_profiles_employment_only BEFORE INSERT OR UPDATE OF learning_path_id ON public.learning_path_academic_profiles FOR EACH ROW EXECUTE FUNCTION public.lp_require_employment();