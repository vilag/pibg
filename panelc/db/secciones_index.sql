-- ============================================================
-- Módulo: Secciones de la página principal
-- Ejecutar este script una sola vez en la base de datos
-- ============================================================

-- Visibilidad de secciones nativas
CREATE TABLE IF NOT EXISTS secciones_visibilidad (
    clave   VARCHAR(60)  NOT NULL PRIMARY KEY,
    nombre  VARCHAR(150) NOT NULL,
    activo  TINYINT(1)   NOT NULL DEFAULT 1
);

INSERT IGNORE INTO secciones_visibilidad (clave, nombre, activo) VALUES
('actividades',       'Actividades Semanales',          1),
('jovenes_lumbrera',  'Jóvenes Lumbrera',               1),
('estudio_biblico',   'Grupos de Estudio Bíblico',      1),
('lecturas',          'Lecturas del Día',                1),
('calendario',        'Calendario y Predicaciones',      1),
('oracion',           'Oración por usted',               1);

-- Secciones personalizadas
CREATE TABLE IF NOT EXISTS secciones_index (
    id           INT AUTO_INCREMENT PRIMARY KEY,
    nombre       VARCHAR(150)  NOT NULL,
    estilo       VARCHAR(30)   NOT NULL DEFAULT 'centrado',
    eyebrow      VARCHAR(200)  DEFAULT NULL,
    titulo       VARCHAR(255)  DEFAULT NULL,
    texto        TEXT          DEFAULT NULL,
    imagen_url   VARCHAR(600)  DEFAULT NULL,
    fondo_oscuro TINYINT(1)    NOT NULL DEFAULT 1,
    btn_texto    VARCHAR(100)  DEFAULT NULL,
    btn_url      VARCHAR(500)  DEFAULT NULL,
    orden        INT           NOT NULL DEFAULT 0,
    activo       TINYINT(1)    NOT NULL DEFAULT 0,
    creado_en    TIMESTAMP     DEFAULT CURRENT_TIMESTAMP
);
