update public.ct_products set image_url = case name
  when 'Camiseta 2026 tractopiedra' then '/tienda/camiseta-2026-tractopiedra.jpg'
  when 'Camiseta algodón colla' then '/tienda/camiseta-algodon-colla.jpg'
  when 'Camiseta Junior old school' then '/tienda/camiseta-junior-old-school.jpg'
  when 'Camiseta old school técnica' then '/tienda/camiseta-old-school-tecnica.jpg'
  when 'Sudadera old school naranja' then '/tienda/sudadera-old-school-naranja.jpg'
  when 'Pañuelo' then '/tienda/panuelo.jpg'
  when 'Cuelgavaso' then '/tienda/cuelgavaso.jpg'
  when 'Vaso' then '/tienda/vaso.jpg'
  else image_url end
where name in ('Camiseta 2026 tractopiedra','Camiseta algodón colla','Camiseta Junior old school','Camiseta old school técnica','Sudadera old school naranja','Pañuelo','Cuelgavaso','Vaso');
