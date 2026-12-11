CREATE POLICY "Admins delete screening audio" ON storage.objects
  FOR DELETE TO authenticated
  USING (bucket_id = 'screening-audio' AND (select public.is_admin((select auth.uid()))));