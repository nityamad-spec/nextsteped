CREATE INDEX capstone_env_project_course_idx ON public.course_capstone_project_environments(project_id,course_id);
DO $$
DECLARE owner_id uuid; valid_term text; employment_id uuid; academic_id uuid; pending_id uuid; project uuid;
BEGIN
 SELECT teacher_id,term INTO owner_id,valid_term FROM public.courses LIMIT 1;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Validation requires an existing professor'; END IF;
 BEGIN
 INSERT INTO public.courses(teacher_id,name,term,course_type,approval_status) VALUES(owner_id,'Capstone rollback employment fixture',valid_term,'employment','approved') RETURNING id INTO employment_id;
 INSERT INTO public.courses(teacher_id,name,term,course_type,approval_status) VALUES(owner_id,'Capstone rollback academic fixture',valid_term,'academic','approved') RETURNING id INTO academic_id;
 INSERT INTO public.courses(teacher_id,name,term,course_type,approval_status) VALUES(owner_id,'Capstone rollback pending fixture',valid_term,'employment','pending') RETURNING id INTO pending_id;
 BEGIN
 INSERT INTO public.course_capstone_projects(course_id,title,description) VALUES(academic_id,'Academic invalid','Description');
 RAISE EXCEPTION 'Academic scope validation failed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.course_capstone_projects(course_id,title,description) VALUES(pending_id,'Pending invalid','Description');
 RAISE EXCEPTION 'Approval validation failed'; EXCEPTION WHEN check_violation THEN NULL; END;
 BEGIN
 INSERT INTO public.course_capstone_projects(course_id,title,description,status,rubric) VALUES(employment_id,'Bad rubric','Description','published','[{"title":"Quality","description":"Correctness","weight":80}]');
 RAISE EXCEPTION 'Rubric validation failed'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.course_capstone_projects(course_id,title,description,status,rubric) VALUES(employment_id,'Valid project','Description','published','[{"title":"Quality","description":"Correctness","weight":100}]') RETURNING id INTO project;
 BEGIN
 INSERT INTO public.course_capstone_project_environments(project_id,course_id,internal_environment) VALUES(project,employment_id,'judge0');
 RAISE EXCEPTION 'Unapproved environment validation failed'; EXCEPTION WHEN check_violation THEN NULL; END;
 INSERT INTO public.internal_coding_environments(course_id,environments,internal_coding_environments_enabled) VALUES(employment_id,ARRAY['judge0','serverless_gpu'],true);
 INSERT INTO public.course_capstone_project_environments(project_id,course_id,internal_environment) VALUES(project,employment_id,'judge0'),(project,employment_id,'serverless_gpu');
 IF (SELECT count(*) FROM public.course_capstone_project_environments WHERE project_id=project) <> 2 THEN RAISE EXCEPTION 'Multiple environment validation failed'; END IF;
 RAISE EXCEPTION 'rollback_capstone_validation' USING ERRCODE='ZX030';
 EXCEPTION WHEN SQLSTATE 'ZX030' THEN NULL;
 END;
END $$;