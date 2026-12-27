/* ============================================================
   compresor_video.js — Compresión de video en el navegador
   Usa WebCodecs a través de Mediabunny: el video nunca se sube,
   así que no aplican los límites de subida ni de CPU del hosting.
============================================================ */
import {
    Input, Output, Conversion, ConversionCanceledError, Quality,
    BlobSource, BufferTarget, StreamTarget, Mp4OutputFormat,
    ALL_FORMATS, canEncodeAudio
} from '../vendors/mediabunny/mediabunny-1.66.8.min.js';

// qp:  cuantizador de H.264 (0-51); menor = más calidad.
// bpp: bits por pixel, solo si el codificador del equipo no acepta cuantizador.
const CALIDADES = {
    maxima: { qp: 19, bpp: 0.16 },
    alta:   { qp: 23, bpp: 0.10 },
    ligera: { qp: 28, bpp: 0.055 }
};
const PREFIJO_TEMP = 'compresor_';
const UN_DIA = 24 * 60 * 60 * 1000;
const ESPERA_DESCARGA = 10 * 60 * 1000;

const $id = id => document.getElementById(id);
const zona = $id('drop_zona');
const entrada = $id('input_video');

let video = null;        // { archivo, input, pista, ancho, alto, duracion, fps, hdr }
let conversion = null;
let ocupado = false;
let cancelado = false;
let temporal = null;     // nombre del archivo temporal vigente
let url_resultado = null;
let num_carga = 0;
let descargado = false;

/* ---- Eventos ---- */
zona.addEventListener('click', () => { if (!ocupado) entrada.click(); });
zona.addEventListener('keydown', e => {
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); zona.click(); }
});
['dragenter', 'dragover'].forEach(ev => zona.addEventListener(ev, e => {
    e.preventDefault();
    zona.classList.add('drag-over');
}));
['dragleave', 'drop'].forEach(ev => zona.addEventListener(ev, e => {
    e.preventDefault();
    zona.classList.remove('drag-over');
}));
zona.addEventListener('drop', e => cargar(e.dataTransfer.files[0]));
entrada.addEventListener('change', () => { cargar(entrada.files[0]); entrada.value = ''; });

$id('form_compresor').addEventListener('submit', e => { e.preventDefault(); comprimir(); });
$id('btn_cancelar').addEventListener('click', () => {
    cancelado = true;
    if (conversion) conversion.cancel();
});
$id('btn_descargar').addEventListener('click', () => { descargado = true; });
$id('btn_otro').addEventListener('click', reiniciar);
window.addEventListener('beforeunload', e => { if (ocupado) e.preventDefault(); });

if (!('VideoEncoder' in window)) {
    mostrar('error_box', window.isSecureContext
        ? 'Este navegador no puede comprimir video. Usa una versión reciente de Chrome o Edge.'
        : 'El compresor necesita una conexión segura. Abre el panel con https://');
    zona.style.display = 'none';
}
limpiar_temporales_viejos();

/* ---- Selección del archivo ---- */
async function cargar(archivo) {
    if (!archivo || ocupado) return;
    reiniciar();
    const turno = num_carga;
    let input;
    try {
        input = new Input({ source: new BlobSource(archivo), formats: ALL_FORMATS });
        const pista = await input.getPrimaryVideoTrack();
        if (!pista) throw new Error('El archivo no contiene video.');
        if (!(await pista.canDecode())) {
            throw new Error('Este navegador no puede leer el códec del video. Prueba con Chrome o Edge, o convierte antes el video a MP4.');
        }
        const datos = {
            archivo, input, pista,
            ancho: await pista.getDisplayWidth(),
            alto: await pista.getDisplayHeight(),
            duracion: await input.computeDuration(),
            fps: (await pista.computePacketStats(100)).averagePacketRate || 30,
            hdr: await pista.hasHighDynamicRange()
        };
        if (turno !== num_carga) { input.dispose(); return; }  // ya se eligió otro archivo
        video = datos;
    } catch (e) {
        if (input) input.dispose();
        if (turno !== num_carga) return;
        console.error(e);
        mostrar('error_box', /unsupported|unrecognizable/i.test(e.message)
            ? 'Formato no soportado. Usa mp4, mov, m4v, mkv, webm o ts.'
            : e.message);
        return;
    }

    $id('archivo_nombre').textContent = archivo.name;
    $id('archivo_detalle').textContent = [
        tamano(archivo.size), video.ancho + '×' + video.alto,
        Math.round(video.fps) + ' fps', tiempo(video.duracion)
    ].join(' · ');
    $id('archivo_info').style.display = 'flex';
    zona.classList.add('tiene-archivo');
    $id('btn_comprimir').disabled = false;
    if (video.hdr) {
        mostrar('aviso_box', 'Este video es HDR. Al comprimirlo pasa a color estándar y los tonos pueden cambiar.');
    }
}

/* ---- Compresión ---- */
async function comprimir() {
    if (!video || ocupado) return;
    estado_ocupado(true);
    cancelado = false;
    ocultar('error_box');
    quitar_resultado();

    let destino = null;
    let sin_ganancia = false;
    try {
        const original = video.archivo.size;
        const calidad = CALIDADES[$id('select_calidad').value];
        const bitrate = Math.round(video.ancho * video.alto * video.fps * calidad.bpp);

        destino = await crear_destino(original, () => {
            // Ya pesa más que el original: no tiene caso terminar
            sin_ganancia = true;
            if (conversion) conversion.cancel();
        });
        const aac = await canEncodeAudio('aac');
        // Conteo real de cuadros: en videos de celular (fps variables) la
        // estimación de la librería puede quedarse corta y fallar al final
        const cuadros = (await video.pista.computePacketStats()).packetCount;

        conversion = await Conversion.init({
            input: video.input,
            output: new Output({
                format: new Mp4OutputFormat({ fastStart: destino.fastStart }),
                target: destino.target
            }),
            tracks: 'all',
            copy: { shiftTolerance: Infinity },
            video: pista => pista.id !== video.pista.id ? { discard: true } : {
                codec: 'avc',
                forceTranscode: true,
                quality: new Quality({ quantizer: calidad.qp, bitrate }),
                maximumPacketCount: cuadros + 64
            },
            // El audio AAC/MP3 se copia intacto; el resto se pasa a AAC
            audio: async pista => {
                const codec = await pista.getCodec();
                if (codec === 'aac' || codec === 'mp3' || !aac) return {};
                return { codec: 'aac', quality: new Quality({ bitrate: 192000 }) };
            },
            showWarnings: false
        });

        const usadas = conversion.utilizedTracks;
        const audios_perdidos = conversion.discardedTracks.filter(d => d.track.type === 'audio').length;
        if (!conversion.isValid || !usadas.some(t => t.type === 'video')) {
            throw new Error('Este equipo no puede codificar un video de esta resolución. Prueba con Chrome o Edge.');
        }
        if (audios_perdidos && !usadas.some(t => t.type === 'audio')) {
            throw new Error('Este navegador no puede convertir el audio del video. Prueba con Chrome o Edge.');
        }
        if (cancelado) throw new ConversionCanceledError();

        const inicio = performance.now();
        conversion.onProgress = p => {
            const seg = (performance.now() - inicio) / 1000;
            const falta = p > 0.02 && seg > 3 ? ' · faltan ' + tiempo(seg / p - seg) : '';
            pintar_progreso(p, 'Comprimiendo ' + Math.floor(p * 100) + '%' + falta);
        };
        await conversion.execute();

        const resultado = await destino.terminar();
        if (resultado.size >= original) {
            sin_ganancia = true;
            throw new Error('sin ganancia');
        }
        mostrar_resultado(resultado, original);
        if (audios_perdidos) {
            mostrar('aviso_box', 'El video tenía una pista de audio adicional que no se pudo convertir. Se conservó el resto del audio.');
        }
    } catch (e) {
        if (destino) await destino.descartar();
        if (sin_ganancia) {
            mostrar('aviso_box', 'Este video ya está bien comprimido: con esta calidad el resultado pesaría más que el original. Conserva el original o prueba una calidad más ligera.');
        } else if (!cancelado) {
            console.error(e);
            mostrar('error_box', e.name === 'QuotaExceededError'
                ? 'No hay espacio suficiente en el disco para guardar el resultado.'
                : 'No se pudo comprimir: ' + e.message);
        }
    } finally {
        conversion = null;
        estado_ocupado(false);
    }
}

/* Escribe en el disco privado del navegador (OPFS) para no llenar la memoria
   con videos largos. Si no está disponible, usa memoria. */
async function crear_destino(limite, al_exceder) {
    let raiz, manejador, archivo;
    const nombre = PREFIJO_TEMP + Date.now() + '.mp4';
    try {
        raiz = await navigator.storage.getDirectory();
        manejador = await raiz.getFileHandle(nombre, { create: true });
        archivo = await manejador.createWritable();
    } catch (e) {
        if (manejador) await raiz.removeEntry(nombre).catch(() => {});
        const target = new BufferTarget();
        return {
            target,
            fastStart: 'in-memory',
            terminar: async () => new Blob([target.buffer], { type: 'video/mp4' }),
            descartar: async () => {}
        };
    }

    temporal = nombre;
    let avisado = false;
    const flujo = new WritableStream({
        async write(trozo) {
            await archivo.write(trozo);
            if (!avisado && trozo.position + trozo.data.byteLength > limite) {
                avisado = true;
                al_exceder();
            }
        },
        close: () => archivo.close(),
        abort: motivo => archivo.abort(motivo)
    });
    return {
        target: new StreamTarget(flujo, { chunked: true }),
        fastStart: 'reserve',   // índice al inicio: el video arranca rápido en la web
        terminar: async () => {
            const f = await manejador.getFile();
            return f.slice(0, f.size, 'video/mp4');
        },
        descartar: async () => {
            await archivo.abort().catch(() => {});
            await borrar_temporal();
        }
    };
}

async function borrar_temporal(nombre = temporal) {
    if (!nombre) return;
    if (nombre === temporal) temporal = null;
    try {
        await (await navigator.storage.getDirectory()).removeEntry(nombre);
    } catch (e) { /* se limpia en otra visita */ }
}

/* Solo los de más de un día: otra pestaña puede estar usando los recientes */
async function limpiar_temporales_viejos() {
    try {
        const raiz = await navigator.storage.getDirectory();
        for await (const nombre of raiz.keys()) {
            if (nombre.startsWith(PREFIJO_TEMP) &&
                Date.now() - parseInt(nombre.slice(PREFIJO_TEMP.length), 10) > UN_DIA) {
                await raiz.removeEntry(nombre).catch(() => {});
            }
        }
    } catch (e) { /* navegador sin OPFS */ }
}

/* ---- Interfaz ---- */
function mostrar_resultado(blob, original) {
    url_resultado = URL.createObjectURL(blob);
    $id('res_original').textContent = tamano(original);
    $id('res_final').textContent = tamano(blob.size);
    $id('res_ahorro').textContent = ((1 - blob.size / original) * 100).toFixed(1) + '%';
    $id('video_resultado').src = url_resultado;
    $id('btn_descargar').href = url_resultado;
    $id('btn_descargar').download = video.archivo.name.replace(/\.[^.]+$/, '') + '_comprimido.mp4';
    $id('resultado_box').style.display = 'block';
    $id('resultado_box').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
}

function quitar_resultado() {
    ocultar('resultado_box');
    ocultar('aviso_box');
    if (url_resultado) {
        $id('video_resultado').removeAttribute('src');
        $id('video_resultado').load();
        const url = url_resultado;
        url_resultado = null;
        if (descargado) {
            // La descarga puede seguir copiando el archivo: se borra más tarde
            const nombre = temporal;
            temporal = null;
            setTimeout(() => { URL.revokeObjectURL(url); borrar_temporal(nombre); }, ESPERA_DESCARGA);
        } else {
            URL.revokeObjectURL(url);
        }
        descargado = false;
    }
    borrar_temporal();
}

function reiniciar() {
    num_carga++;
    quitar_resultado();
    ocultar('error_box');
    ocultar('archivo_info');
    if (video) video.input.dispose();
    video = null;
    zona.classList.remove('tiene-archivo');
    $id('btn_comprimir').disabled = true;
}

function estado_ocupado(si) {
    ocupado = si;
    $id('btn_comprimir').disabled = si || !video;
    $id('select_calidad').disabled = si;
    $id('progreso_video').style.display = si ? 'block' : 'none';
    if (si) pintar_progreso(0, 'Preparando…');
}

function pintar_progreso(p, texto) {
    $id('barra_fill').style.width = (p * 100) + '%';
    $id('progreso_texto').textContent = texto;
}

function mostrar(id, texto) {
    $id(id).textContent = texto;
    $id(id).style.display = 'block';
}
function ocultar(id) { $id(id).style.display = 'none'; }

function tamano(bytes) {
    const mb = bytes / 1048576;
    return mb >= 1024 ? (mb / 1024).toFixed(2) + ' GB' : mb.toFixed(mb < 10 ? 2 : 1) + ' MB';
}

function tiempo(seg) {
    seg = Math.round(seg);
    const h = Math.floor(seg / 3600), m = Math.floor(seg % 3600 / 60), s = seg % 60;
    return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s).padStart(2, '0');
}
