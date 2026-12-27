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
// Tamaño máximo en bytes. 64 MB es el límite de WhatsApp para videos;
// 16 MB era el anterior y sirve para conexiones lentas o teléfonos viejos.
const METAS = { whatsapp64: 64e6, whatsapp16: 16e6 };
const MIN_BITS_VIDEO = 150000;   // por debajo, ni 360p se ve aceptable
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
$id('select_calidad').addEventListener('change', pintar_nota);
pintar_nota();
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

    const original = video.archivo.size;
    const opcion = $id('select_calidad').value;
    const meta = METAS[opcion];
    try {
        // Conteo real de cuadros: en videos de celular (fps variables) la
        // estimación de la librería puede quedarse corta y fallar al final
        const datos = await video.pista.computePacketStats();
        if (meta) {
            await comprimir_a_meta(meta, datos);
        } else {
            const calidad = CALIDADES[opcion];
            const r = await convertir({
                limite: original,
                video: {
                    quality: new Quality({
                        quantizer: calidad.qp,
                        bitrate: Math.round(video.ancho * video.alto * video.fps * calidad.bpp)
                    }),
                    maximumPacketCount: datos.packetCount + 64
                },
                // El audio AAC/MP3 se copia intacto; el resto se pasa a AAC
                audio: async (pista, aac) => {
                    const codec = await pista.getCodec();
                    if (codec === 'aac' || codec === 'mp3' || !aac) return {};
                    return { codec: 'aac', quality: new Quality({ bitrate: 192000 }) };
                }
            });
            if (r.excedido) {
                mostrar('aviso_box', 'Este video ya está bien comprimido: con esta calidad el resultado pesaría más que el original. Conserva el original o prueba una calidad más ligera.');
            } else {
                mostrar_resultado(r.blob, original, '_comprimido');
                if (r.audios_perdidos) {
                    mostrar('aviso_box', 'El video tenía una pista de audio adicional que no se pudo convertir. Se conservó el resto del audio.');
                }
            }
        }
    } catch (e) {
        if (!cancelado) {
            console.error(e);
            mostrar('error_box', e.name === 'QuotaExceededError'
                ? 'No hay espacio suficiente en el disco para guardar el resultado.'
                : 'No se pudo comprimir: ' + e.message);
        }
    } finally {
        estado_ocupado(false);
    }
}

/* Reparte el tamaño disponible entre audio y video, elige la resolución que
   ese bitrate puede sostener y reintenta si el codificador se pasa. */
async function comprimir_a_meta(meta, datos) {
    const { archivo, input, pista, ancho, alto, duracion } = video;
    const mb_meta = meta / 1e6;

    const pista_audio = await input.getPrimaryAudioTrack();
    const codec_audio = pista_audio && await pista_audio.getCodec();
    if (archivo.size <= meta && /\.(mp4|m4v)$/i.test(archivo.name)
        && await pista.getCodec() === 'avc' && (!pista_audio || codec_audio === 'aac')) {
        mostrar('aviso_box', 'Este video ya pesa menos de ' + mb_meta + ' MB. Puedes enviarlo por WhatsApp sin comprimirlo.');
        return;
    }

    const bits = meta * 8 * 0.95 / duracion;   // 5% de margen para el contenedor
    let bits_audio = 0;
    let copiar_audio = false;
    if (pista_audio) {
        bits_audio = bits > 1000000 ? 128000 : 96000;   // 96 kbps es el mínimo de AAC en Windows
        if (codec_audio === 'aac') {
            const actual = (await pista_audio.computePacketStats()).averageBitrate;
            if (actual <= bits_audio * 1.1 || !(await canEncodeAudio('aac'))) {
                copiar_audio = true;
                bits_audio = actual;
            }
        }
    }

    let bits_video = bits - bits_audio;
    if (bits_video < MIN_BITS_VIDEO) {
        const max = meta * 8 * 0.95 / (bits_audio + MIN_BITS_VIDEO);
        throw new Error('el video es demasiado largo para dejarlo en ' + mb_meta + ' MB con una calidad aceptable (máximo aproximado: ' + tiempo(max) + '). '
            + (meta < METAS.whatsapp64 ? 'Prueba la opción de 64 MB, recorta' : 'Recorta')
            + ' el video, o usa la calidad Ligera y envíalo en WhatsApp como Documento, que admite hasta 2 GB.');
    }

    const fps = Math.min(datos.averagePacketRate || 30, 30);
    const lado = Math.min(ancho, alto);
    const opciones = [720, 540, 480, 360].filter(l => l < lado);
    if (lado <= 720) opciones.unshift(lado);
    const medidas = l => [ancho, alto].map(x => Math.max(2, Math.round(x * l / lado / 2) * 2));
    let nivel = 0;

    for (let intento = 1; intento <= 4; intento++) {
        while (nivel < opciones.length - 1) {
            const [a, b] = medidas(opciones[nivel]);
            if (bits_video / (a * b * fps) >= 0.05) break;
            nivel++;
        }
        const [w, h] = medidas(opciones[nivel]);
        // Más bitrate que esto, o que 1.5 veces el del original, no aporta calidad visible
        bits_video = Math.min(bits_video, w * h * fps * 0.15, datos.averageBitrate * 1.5);

        const r = await convertir({
            limite: meta,
            proyectar: true,
            etiqueta: intento > 1 ? 'Ajustando el tamaño (intento ' + intento + ')' : 'Comprimiendo',
            video: {
                width: w,
                height: h,
                fit: 'fill',
                ...(datos.averagePacketRate > 31 ? { frameRate: 30 } : {}),
                // Constante: respeta mucho mejor el tamaño pedido que el variable
                quality: new Quality({ bitrate: Math.round(bits_video), bitrateMode: 'constant' }),
                maximumPacketCount: Math.max(datos.packetCount, Math.ceil(duracion * 30)) + 64
            },
            audio: async p => {
                if (p.id !== pista_audio.id) return { discard: true };
                if (copiar_audio) return {};
                return {
                    codec: 'aac',
                    forceTranscode: true,
                    quality: new Quality({ bitrate: bits_audio }),
                    ...(await p.getNumberOfChannels() > 2 ? { numberOfChannels: 2 } : {})
                };
            }
        });
        if (!r.excedido) {
            mostrar_resultado(r.blob, archivo.size, '_whatsapp');
            mostrar('aviso_box', 'Listo para WhatsApp. El video quedó en ' + w + '×' + h
                + '. Revisa que se vea bien antes de enviarlo.');
            return;
        }
        // Corrige según lo que de verdad ocupó el video (r.excedido = tamaño / meta)
        const real = Math.max(meta * 8 / duracion * r.excedido - bits_audio, bits_video);
        bits_video *= Math.max(0.3, (bits - bits_audio) / real * 0.92);
        if (intento > 1 && nivel < opciones.length - 1) nivel++;
    }
    throw new Error('no se logró bajar a ' + mb_meta + ' MB. Recorta el video e inténtalo de nuevo.');
}

/* Una pasada de conversión. Devuelve { blob, audios_perdidos }, o { excedido }
   con la proporción estimada sobre el límite si el resultado no cabe.
   Con proyectar, se detiene en cuanto es claro que no va a caber. */
async function convertir({ limite, proyectar = false, video: op_video, audio, etiqueta = 'Comprimiendo' }) {
    let destino = null;
    let excedido = 0;
    let avance = 0;
    try {
        destino = await crear_destino(bytes => {
            if (excedido) return;
            const estimado = bytes / limite / Math.max(avance, 0.05);
            if (bytes > limite || (proyectar && avance > 0.3 && estimado > 1.25)) {
                excedido = Math.max(1, estimado);
                if (conversion) conversion.cancel();
            }
        });
        const aac = await canEncodeAudio('aac');

        conversion = await Conversion.init({
            input: video.input,
            output: new Output({
                format: new Mp4OutputFormat({ fastStart: destino.fastStart }),
                target: destino.target
            }),
            tracks: 'all',
            copy: { shiftTolerance: Infinity },
            video: pista => pista.id !== video.pista.id
                ? { discard: true }
                : { codec: 'avc', forceTranscode: true, ...op_video },
            audio: pista => audio(pista, aac),
            showWarnings: false
        });

        const usadas = conversion.utilizedTracks;
        const audios_perdidos = conversion.discardedTracks.filter(d =>
            d.track.type === 'audio' && d.reason !== 'discarded_by_user').length;
        if (!conversion.isValid || !usadas.some(t => t.type === 'video')) {
            throw new Error('Este equipo no puede codificar un video de esta resolución. Prueba con Chrome o Edge.');
        }
        if (audios_perdidos && !usadas.some(t => t.type === 'audio')) {
            throw new Error('Este navegador no puede convertir el audio del video. Prueba con Chrome o Edge.');
        }
        if (cancelado) throw new ConversionCanceledError();

        const inicio = performance.now();
        conversion.onProgress = p => {
            avance = p;
            const seg = (performance.now() - inicio) / 1000;
            const falta = p > 0.02 && seg > 3 ? ' · faltan ' + tiempo(seg / p - seg) : '';
            pintar_progreso(p, etiqueta + ' ' + Math.floor(p * 100) + '%' + falta);
        };
        await conversion.execute();

        const blob = await destino.terminar();
        if (blob.size >= limite) {
            await destino.descartar();
            return { excedido: blob.size / limite };
        }
        return { blob, audios_perdidos };
    } catch (e) {
        if (destino) await destino.descartar();
        if (excedido && !cancelado) return { excedido };
        throw e;
    } finally {
        conversion = null;
    }
}

/* Escribe en el disco privado del navegador (OPFS) para no llenar la memoria
   con videos largos. Si no está disponible, usa memoria. */
async function crear_destino(al_escribir) {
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
    const flujo = new WritableStream({
        async write(trozo) {
            await archivo.write(trozo);
            al_escribir(trozo.position + trozo.data.byteLength);
        },
        close: () => archivo.close(),
        abort: motivo => archivo.abort(motivo)
    });
    return {
        target: new StreamTarget(flujo, { chunked: true, chunkSize: 1024 * 1024 }),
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
function pintar_nota() {
    const whatsapp = $id('select_calidad').value in METAS;
    $id('nota_whatsapp').style.display = whatsapp ? 'block' : 'none';
    $id('nota_calidad').style.display = whatsapp ? 'none' : 'block';
}

function mostrar_resultado(blob, original, sufijo) {
    url_resultado = URL.createObjectURL(blob);
    $id('res_original').textContent = tamano(original);
    $id('res_final').textContent = tamano(blob.size);
    $id('res_ahorro').textContent = Math.max(0, (1 - blob.size / original) * 100).toFixed(1) + '%';
    $id('video_resultado').src = url_resultado;
    $id('btn_descargar').href = url_resultado;
    $id('btn_descargar').download = video.archivo.name.replace(/\.[^.]+$/, '') + sufijo + '.mp4';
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
