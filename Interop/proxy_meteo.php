<?php
/**
 * Proxy pour l'API InfoClimat
 */

// Activer les erreurs pour diagnostic
error_reporting(E_ALL);
ini_set('display_errors', 1);

header('Content-Type: application/json');
header('Access-Control-Allow-Origin: *');

$lat = $_GET['lat'] ?? '48.6921';
$lon = $_GET['lon'] ?? '6.1844';

// Clé API InfoClimat
$api_key = "ARsDFFIsBCZRfFtsD3lSe1Q8ADUPeVRzBHgFZgtuAH1UMQNgUTNcPlU5VClSfVZkUn8AYVxmVW0Eb1I2WylSLgFgA25SNwRuUT1bPw83UnlUeAB9DzFUcwR4BWMLYwBhVCkDb1EzXCBVOFQoUmNWZlJnAH9cfFVsBGRSPVs1UjEBZwNkUjIEYVE6WyYPIFJjVGUAZg9mVD4EbwVhCzMAMFQzA2JRMlw5VThUKFJiVmtSZQBpXGtVbwRlUjVbKVIuARsDFFIsBCZRfFtsD3lSe1QyAD4PZA%3D%3D";

// URL de l'API InfoClimat
$api_url = "https://www.infoclimat.fr/public-api/gfs/json?_ll={$lat},{$lon}&_auth={$api_key}&_c=19f3aa7d766b6ba91191c8be71dd1ab2";

// Forcer l'utilisation du proxy sur webetu
$is_webetu = true; 

// utilisation de cURL pour webetu
if ($is_webetu && function_exists('curl_init')) {
    $ch = curl_init();
    curl_setopt($ch, CURLOPT_URL, $api_url);
    curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
    curl_setopt($ch, CURLOPT_TIMEOUT, 10);
    curl_setopt($ch, CURLOPT_PROXY, 'www-cache:3128');
    curl_setopt($ch, CURLOPT_SSL_VERIFYPEER, false);
    curl_setopt($ch, CURLOPT_SSL_VERIFYHOST, false);
    
    $json_data = curl_exec($ch);
    $curl_error = curl_error($ch);
    $curl_info = curl_getinfo($ch);
    curl_close($ch);
    
    if ($json_data === false || !empty($curl_error)) {
        http_response_code(500);
        echo json_encode([
            'error' => 'Impossible de contacter l\'API InfoClimat (cURL)',
            'curl_error' => $curl_error,
            'curl_info' => $curl_info,
            'api_url' => $api_url,
            'proxy_used' => 'www-cache:3128'
        ], JSON_PRETTY_PRINT);
        exit;
    }
} else {
    // file_get_contents pour local
    $context_options = array(
        'http' => array(
            'timeout' => 10,
            'ignore_errors' => true
        ),
        'ssl' => array(
            'verify_peer' => false,
            'verify_peer_name' => false
        )
    );
    
    $context = stream_context_create($context_options);
    $json_data = @file_get_contents($api_url, false, $context);
    
    if ($json_data === false) {
        $error = error_get_last();
        http_response_code(500);
        echo json_encode([
            'error' => 'Impossible de contacter l\'API InfoClimat',
            'details' => $error ? $error['message'] : 'Erreur inconnue'
        ], JSON_PRETTY_PRINT);
        exit;
    }
}

echo $json_data;
?>