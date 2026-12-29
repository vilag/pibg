CREATE TABLE IF NOT EXISTS calendario_no_transmite (
  id INT(11) NOT NULL AUTO_INCREMENT,
  nom_activ VARCHAR(256) DEFAULT NULL,
  nom_activ_norm VARCHAR(256) DEFAULT NULL,
  fecha_hora DATETIME DEFAULT NULL,
  PRIMARY KEY (id),
  UNIQUE KEY nom_activ_norm_unique (nom_activ_norm)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
