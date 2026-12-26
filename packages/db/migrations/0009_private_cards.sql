ALTER TABLE private_books
 ADD COLUMN details jsonb,
 ADD COLUMN cards jsonb,
 ADD COLUMN generation text,
 ADD COLUMN lease timestamptz;
