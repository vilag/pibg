<?php
session_start();

// Borra datos: solo por POST, con sesión de administrador del panel y token CSRF
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    http_response_code(405);
    exit('Método no permitido.');
}
if (!isset($_SESSION['nombre']) || ($_SESSION['administrador'] ?? 0) != 1) {
    http_response_code(403);
    exit('Acceso denegado. Inicia sesión en el panel como administrador.');
}
$token = $_POST['csrf_token'] ?? '';
if (empty($_SESSION['csrf_preguntas']) || !is_string($token) || !hash_equals($_SESSION['csrf_preguntas'], $token)) {
    http_response_code(403);
    exit('La solicitud no es válida o expiró. Vuelve a abrir la lista de preguntas.');
}

require('config/global.php');

$table_name = 'semana_juventud';

$mysqli = new mysqli(DB_HOST, DB_USERNAME, DB_PASSWORD, DB_NAME);
if ($mysqli->connect_errno) {
    http_response_code(500);
    die("Error al conectar con la base de datos.");
}

$sql = "DELETE FROM `$table_name`";
if ($mysqli->query($sql)) {
    echo "<script>alert('Todas las preguntas han sido eliminadas correctamente.'); window.location.href='preguntas.php';</script>";
} else {
    echo "<script>alert('Error al eliminar: " . addslashes($mysqli->error) . "'); window.location.href='preguntas.php';</script>";
}

$mysqli->close();
?>
