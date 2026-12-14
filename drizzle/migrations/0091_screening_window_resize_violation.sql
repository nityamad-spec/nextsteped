ALTER TABLE public.screening_violations DROP CONSTRAINT screening_violations_kind_check;
ALTER TABLE public.screening_violations ADD CONSTRAINT screening_violations_kind_check
  CHECK (kind = ANY (ARRAY['tab_hidden'::text, 'window_blur'::text, 'fullscreen_exit'::text, 'page_hide'::text, 'window_resize'::text]));