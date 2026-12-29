-- Agregar columna nombre para identificar cada anuncio
ALTER TABLE modal_bienvenida
    ADD COLUMN `nombre` VARCHAR(255) NOT NULL DEFAULT 'Anuncio' AFTER `id`;

-- Si ya tienes un registro existente, actualiza su nombre
UPDATE modal_bienvenida SET nombre = 'Anuncio inicial' WHERE nombre = 'Anuncio';
