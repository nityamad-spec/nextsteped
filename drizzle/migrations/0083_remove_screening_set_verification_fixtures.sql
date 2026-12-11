ALTER TABLE public.screening_sections DISABLE TRIGGER screening_sections_guard;
ALTER TABLE public.screening_questions DISABLE TRIGGER screening_questions_guard;
ALTER TABLE public.screening_coding_tests DISABLE TRIGGER screening_coding_tests_guard;

DELETE FROM public.screening_candidates WHERE test_id IN ('f85341fd-c33c-4574-9522-416cba8779b5','23ae6f81-0c32-4833-be79-dcc811f210a2');
DELETE FROM public.screening_coding_tests WHERE question_id IN (SELECT q.id FROM public.screening_questions q JOIN public.screening_sections s ON s.id=q.section_id WHERE s.test_id IN ('f85341fd-c33c-4574-9522-416cba8779b5','23ae6f81-0c32-4833-be79-dcc811f210a2'));
DELETE FROM public.screening_questions WHERE section_id IN (SELECT id FROM public.screening_sections WHERE test_id IN ('f85341fd-c33c-4574-9522-416cba8779b5','23ae6f81-0c32-4833-be79-dcc811f210a2'));
DELETE FROM public.screening_sections WHERE test_id IN ('f85341fd-c33c-4574-9522-416cba8779b5','23ae6f81-0c32-4833-be79-dcc811f210a2');
DELETE FROM public.screening_tests WHERE id IN ('f85341fd-c33c-4574-9522-416cba8779b5','23ae6f81-0c32-4833-be79-dcc811f210a2');
DELETE FROM public.profiles WHERE id='c5c81480-7765-4a35-8f96-99a518ec29cb';

ALTER TABLE public.screening_sections ENABLE TRIGGER screening_sections_guard;
ALTER TABLE public.screening_questions ENABLE TRIGGER screening_questions_guard;
ALTER TABLE public.screening_coding_tests ENABLE TRIGGER screening_coding_tests_guard;