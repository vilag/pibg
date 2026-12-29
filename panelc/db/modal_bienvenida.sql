CREATE TABLE IF NOT EXISTS `modal_bienvenida` (
  `id` int(11) NOT NULL AUTO_INCREMENT,
  `habilitado` tinyint(1) NOT NULL DEFAULT 1,
  `titulo` varchar(255) NOT NULL DEFAULT '¡Bienvenido!',
  `mensaje` text DEFAULT NULL,
  `video_espanol` varchar(1000) DEFAULT '',
  `video_ingles` varchar(1000) DEFAULT '',
  `video_koreano` varchar(1000) DEFAULT '',
  `video_frances` varchar(1000) DEFAULT '',
  `fecha_actualizacion` timestamp NOT NULL DEFAULT current_timestamp() ON UPDATE current_timestamp(),
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO `modal_bienvenida` (`habilitado`, `titulo`, `mensaje`, `video_espanol`, `video_ingles`, `video_koreano`, `video_frances`)
VALUES (1, '¡Bienvenido!', 'Selecciona tu idioma preferido para ver el video de bienvenida.', '', '', '', '');
