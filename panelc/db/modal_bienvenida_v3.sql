-- v3: modal flexible (tipo directo / selector de opciones dinámicas)

ALTER TABLE modal_bienvenida
    ADD COLUMN tiene_selector TINYINT(1)    NOT NULL DEFAULT 0   AFTER mensaje,
    ADD COLUMN tipo_directo   VARCHAR(10)   NOT NULL DEFAULT ''   AFTER tiene_selector,
    ADD COLUMN url_directo    VARCHAR(1000) NOT NULL DEFAULT ''   AFTER tipo_directo,
    ADD COLUMN opciones       TEXT          DEFAULT NULL          AFTER url_directo;

-- Eliminar columnas de idioma fijo (ya no se usan)
ALTER TABLE modal_bienvenida
    DROP COLUMN video_espanol,
    DROP COLUMN video_ingles,
    DROP COLUMN video_koreano,
    DROP COLUMN video_frances;
