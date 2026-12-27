<?php
ob_start();
session_start();

if (!isset($_SESSION["nombre"])) {
    header("Location: login.php");
    exit;
}

require 'header.php';

$es_admin = !empty($_SESSION['administrador']) && $_SESSION['administrador'] == 1;
?>

<div class="main-panel">
  <div class="content-wrapper">

    <link rel="stylesheet" href="css/transcriptor.css">
    <link rel="stylesheet" href="css/compresor_video.css?v=<?php echo filemtime(__DIR__ . '/css/compresor_video.css'); ?>">

    <div class="tr-wrap">
<?php if (!$es_admin): ?>
      <div class="tr-card">No tienes acceso a este módulo.</div>
<?php else: ?>

      <div class="tr-card">
        <div class="tr-card-title">Compresor de video</div>

        <form id="form_compresor" autocomplete="off">

          <div id="drop_zona" role="button" tabindex="0">
            <div class="drop-icono">🎬</div>
            <div class="drop-titulo">Arrastra tu video aquí o haz clic para seleccionar</div>
            <div class="drop-sub">
              <b>Formatos:</b> mp4, mov, m4v, mkv, webm, ts<br>
              El video se procesa en tu computadora; no se sube a internet.
            </div>
          </div>
          <input type="file" id="input_video" accept="video/*,.mkv,.ts" style="display:none;">

          <div id="archivo_info">
            <span id="archivo_icono">🎬</span>
            <div class="archivo-datos">
              <div class="nombre" id="archivo_nombre"></div>
              <div class="tamano" id="archivo_detalle"></div>
            </div>
          </div>

          <label class="tr-label" for="select_calidad">Calidad</label>
          <select id="select_calidad" class="tr-select">
            <optgroup label="Conservar calidad">
            <option value="maxima">Máxima: sin diferencia visible, archivo más grande</option>
            <option value="alta" selected>Alta: diferencia casi imperceptible (recomendada)</option>
            <option value="ligera">Ligera: archivo más pequeño, puede notarse en escenas con movimiento</option>
            </optgroup>
            <optgroup label="Para enviar por WhatsApp">
            <option value="whatsapp64">WhatsApp: hasta 64 MB (recomendada para WhatsApp)</option>
            <option value="whatsapp16">WhatsApp ligero: hasta 16 MB (envío rápido, menos calidad)</option>
            </optgroup>
          </select>
          <p class="cv-nota" id="nota_whatsapp" style="display:none;">
            Se baja la resolución y la calidad solo lo necesario para no pasar del tamaño elegido.
            Mientras más largo sea el video, menos nítido quedará. Guarda el original.
          </p>
          <p class="cv-nota" id="nota_calidad">
            Se conservan la resolución y los cuadros por segundo. El resultado es un MP4 (H.264)
            que se reproduce en cualquier dispositivo. Guarda el original si lo vas a editar después.
          </p>

          <button type="submit" class="tr-btn-main" id="btn_comprimir" disabled>Comprimir video</button>
        </form>

        <div id="progreso_video">
          <div class="tr-barra-wrap"><div class="tr-barra-fill" id="barra_fill"></div></div>
          <div class="cv-progreso-pie">
            <span id="progreso_texto" role="status"></span>
            <button type="button" class="tr-btn-sec tr-btn-danger" id="btn_cancelar">Cancelar</button>
          </div>
        </div>

        <div id="aviso_box" role="status"></div>
        <div id="error_box" role="alert"></div>
      </div>

      <div class="tr-card" id="resultado_box">
        <div class="tr-card-title">Resultado</div>
        <div class="cv-cifras">
          <div class="cv-cifra"><span>Original</span><strong id="res_original"></strong></div>
          <div class="cv-cifra"><span>Comprimido</span><strong id="res_final"></strong></div>
          <div class="cv-cifra"><span>Reducción</span><strong id="res_ahorro"></strong></div>
        </div>
        <video id="video_resultado" controls playsinline></video>
        <div class="tr-actions">
          <a class="tr-btn-sec cv-descargar" id="btn_descargar">Descargar video</a>
          <button type="button" class="tr-btn-sec" id="btn_otro">Comprimir otro</button>
        </div>
      </div>

<?php endif; ?>
    </div><!-- /tr-wrap -->

  </div><!-- content-wrapper -->

<?php require "footer.php"; ?>

<?php if ($es_admin): ?>
<script type="module" src="scripts/compresor_video.js?v=<?php echo filemtime(__DIR__ . '/scripts/compresor_video.js'); ?>"></script>
<?php endif; ?>
<?php ob_end_flush(); ?>
