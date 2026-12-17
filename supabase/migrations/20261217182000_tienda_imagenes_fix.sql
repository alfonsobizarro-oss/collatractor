-- Las fotos /tienda/*.jpg no están en el repo (binarios); la app usa las incrustadas.
update public.ct_products set image_url = '' where image_url like '/tienda/%';
