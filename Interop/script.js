/**
 * Circulation - Script principal
 * Application de visualisation des vélos partagés VeloLib à Nancy
 * 
 * @author Julien DEFOLIE
 * @version 1.0
 * @date 2026
 */

// CONFIGURATION
const CONFIG = {
    // URLs des APIs
    apis: {
        ipGeolocation: 'http://ip-api.com/json/',
        velolibBase: 'https://api.cyclocity.fr/contracts/nancy/gbfs/v2/',
        velolibStationInfo: 'https://api.cyclocity.fr/contracts/nancy/gbfs/v2/station_information.json',
        velolibStationStatus: 'https://api.cyclocity.fr/contracts/nancy/gbfs/v2/station_status.json',
        weather: 'https://www.infoclimat.fr/public-api/gfs/json',
        weatherApiKey: 'ARsDFFIsBCZRfFtsD3lSe1Q8ADUPeVRzBHgFZgtuAH1UMQNgUTNcPlU5VClSfVZkUn8AYVxmVW0Eb1I2WylSLgFgA25SNwRuUT1bPw83UnlUeAB9DzFUcwR4BWMLYwBhVCkDb1EzXCBVOFQoUmNWZlJnAH9cfFVsBGRSPVs1UjEBZwNkUjIEYVE6WyYPIFJjVGUAZg9mVD4EbwVhCzMAMFQzA2JRMlw5VThUKFJiVmtSZQBpXGtVbwRlUjVbKVIuARsDFFIsBCZRfFtsD3lSe1QyAD4PZA%3D%3D',
        airQuality: 'https://services3.arcgis.com/Is0UwT37raQYl9Jj/arcgis/rest/services/ind_grandest/FeatureServer/0/query'
    },

    // Coordonnées par défaut (Nancy)
    defaultLocation: {
        latitude: 48.6921,
        longitude: 6.1844,
        city: 'Nancy'
    },

    // Config de la carte Leaflet
    map: {
        zoom: 13,
        maxZoom: 18,
        tileLayer: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
        attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
    }
};

// VARIABLES GLOBALES
let map = null;
let userMarker = null;
let stationMarkers = [];
let userData = {
    location: null,
    weather: null,
    airQuality: null,
    stations: []
};

// INITIALISATION
document.addEventListener('DOMContentLoaded', async () => {
    displayApiLinks();

    try {
        await getUserLocation();
        initializeMap();
        await Promise.all([
            loadWeatherData(),
            loadAirQualityData(),
            loadVelolibStations()
        ]);
        generateRecommendation();
    } catch (error) {
        displayError('Erreur lors du chargement des données');
    }
});

// GÉOLOCALISATION
async function getUserLocation() {
    try {
        const response = await fetch(`${CONFIG.apis.ipGeolocation}?lang=fr&fields=status,message,country,regionName,city,zip,lat,lon`);

        if (!response.ok) {
            throw new Error(`Erreur HTTP: ${response.status}`);
        }

        const data = await response.json();

        if (data.status === 'success') {
            userData.location = {
                latitude: data.lat,
                longitude: data.lon,
                city: data.city,
                region: data.regionName,
                zip: data.zip || '',
                country: data.country
            };

            const isNancyArea = userData.location.city &&
                (userData.location.city.toLowerCase().includes('nancy') ||
                    userData.location.region.toLowerCase().includes('lorraine') ||
                    userData.location.region.toLowerCase().includes('meurthe'));

            if (!isNancyArea) userData.location = CONFIG.defaultLocation;

            document.getElementById('location-info').innerHTML = `
                📍 Votre position : ${userData.location.city}, ${userData.location.region || 'Grand Est'} 
                (${userData.location.latitude.toFixed(4)}, ${userData.location.longitude.toFixed(4)})
            `;

        } else {
            userData.location = CONFIG.defaultLocation;
        }

    } catch (error) {
        userData.location = CONFIG.defaultLocation;
        document.getElementById('location-info').innerHTML = `
            📍 Position par défaut : ${CONFIG.defaultLocation.city}
        `;
    }
}

// CARTE LEAFLET
function initializeMap() {
    if (!userData.location) return;

    map = L.map('map').setView(
        [userData.location.latitude, userData.location.longitude],
        CONFIG.map.zoom
    );

    L.tileLayer(CONFIG.map.tileLayer, {
        maxZoom: CONFIG.map.maxZoom,
        attribution: CONFIG.map.attribution
    }).addTo(map);

    userMarker = L.marker([userData.location.latitude, userData.location.longitude], {
        icon: L.icon({
            iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-blue.png',
            shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
            iconSize: [25, 41],
            iconAnchor: [12, 41],
            popupAnchor: [1, -34],
            shadowSize: [41, 41]
        })
    }).addTo(map);

    userMarker.bindPopup(`
        <div class="popup-title">📍 Votre position</div>
        <div class="popup-info">
            <span class="popup-label">Ville :</span>
            <span class="popup-value">${userData.location.city}</span>
        </div>
    `);
}

// DONNÉES MÉTÉO
async function loadWeatherData() {
    const weatherPanel = document.getElementById('weather-data');

    try {
        const url = `proxy_meteo.php?lat=${userData.location.latitude}&lon=${userData.location.longitude}`;
        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`Erreur HTTP: ${response.status}`);
        }

        const data = await response.json();

        if (data.request_state !== 200 || !data) {
            throw new Error('L\'API météo a retourné une erreur');
        }

        const systemKeys = ['request_state', 'request_key', 'message', 'model_run', 'source'];
        const dateKeys = Object.keys(data)
            .filter(key => !systemKeys.includes(key))
            .sort();

        if (dateKeys.length === 0) {
            throw new Error('Aucune donnée météo disponible dans la réponse');
        }

        const currentForecast = data[dateKeys[0]];

        let temp = 0;
        if (currentForecast.temperature) {
            const tempKelvin = currentForecast.temperature['2m'] || currentForecast.temperature.sol || 0;
            temp = tempKelvin - 273.15;
        } else if (currentForecast.temp) {
            temp = currentForecast.temp - 273.15;
        }

        let wind = 0;
        if (currentForecast.vent_moyen && currentForecast.vent_moyen['10m']) {
            wind = currentForecast.vent_moyen['10m'] * 3.6;
        } else if (currentForecast.vent) {
            wind = currentForecast.vent * 3.6;
        }

        userData.weather = {
            temperature: Math.round(temp),
            wind: Math.round(wind),
            rain: (currentForecast.pluie || 0) > 0,
            humidity: currentForecast.humidite?.['2m'] || 0,
            description: currentForecast.condition || 'N/A'
        };

        weatherPanel.innerHTML = `
            <div class="weather-item">
                <div class="weather-icon">🌡️</div>
                <div class="weather-info">
                    <div class="weather-value">${userData.weather.temperature}°C</div>
                    <div class="weather-label">Température</div>
                </div>
            </div>
            <div class="weather-item">
                <div class="weather-icon">💨</div>
                <div class="weather-info">
                    <div class="weather-value">${userData.weather.wind} km/h</div>
                    <div class="weather-label">Vent</div>
                </div>
            </div>
            <div class="weather-item">
                <div class="weather-icon">${userData.weather.rain ? '🌧️' : '🌤️'}</div>
                <div class="weather-info">
                    <div class="weather-value">${userData.weather.rain ? 'Pluie' : 'Sec'}</div>
                    <div class="weather-label">Précipitations</div>
                </div>
            </div>
        `;

    } catch (error) {
        userData.weather = {
            temperature: 0,
            wind: 0,
            rain: false,
            description: 'Données indisponibles'
        };

        weatherPanel.innerHTML = '<div class="error">❌ Impossible de charger les données météo. Vérifiez que le fichier proxy_meteo.php est accessible.</div>';
    }
}

// QUALITÉ DE L'AIR
async function loadAirQualityData() {

    const airQualityPanel = document.getElementById('air-quality-data');

    try {
        const cityName = userData.location.city || 'Nancy';
        const url = `${CONFIG.apis.airQuality}?where=lib_zone%3D%27${encodeURIComponent(cityName)}%27&outFields=*&f=pjson`;

        const response = await fetch(url);

        if (!response.ok) {
            throw new Error(`Erreur HTTP: ${response.status}`);
        }

        const data = await response.json();

        if (!data.features || data.features.length === 0) {
            if (cityName !== 'Nancy') {
                const nancyUrl = `${CONFIG.apis.airQuality}?where=lib_zone%3D%27Nancy%27&outFields=*&f=pjson`;
                const nancyResponse = await fetch(nancyUrl);
                const nancyData = await nancyResponse.json();
                if (nancyData.features && nancyData.features.length > 0) {
                    data.features = nancyData.features;
                } else {
                    throw new Error('Aucune donnée de qualité de l\'air disponible');
                }
            } else {
                throw new Error('Aucune donnée de qualité de l\'air disponible');
            }
        }

        const currentTime = Date.now();
        let bestMatch = null;
        let closestTimeDiff = Infinity;

        for (const feature of data.features) {
            const attrs = feature.attributes;
            const dateEch = attrs.date_ech || 0;
            const timeDiff = Math.abs(currentTime - dateEch);

            if (timeDiff < closestTimeDiff) {
                closestTimeDiff = timeDiff;
                bestMatch = attrs;
            }
        }

        if (!bestMatch) {
            throw new Error('Aucune donnée valide trouvée');
        }

        const qualityIndex = bestMatch.code_qual || 1;
        const qualityLabels = ['', 'Bon', 'Moyen', 'Dégradé', 'Mauvais', 'Très mauvais', 'Extrêmement mauvais'];
        const qualityIcons = ['', '😊', '😐', '😕', '😟', '😨', '🤢'];

        userData.airQuality = {
            index: qualityIndex,
            label: bestMatch.lib_qual || qualityLabels[qualityIndex] || 'Inconnu',
            icon: qualityIcons[qualityIndex] || '❓',
            color: bestMatch.coul_qual || '#50F0E6',
            date: new Date(bestMatch.date_ech).toLocaleDateString('fr-FR')
        };

        airQualityPanel.innerHTML = `
            <div class="air-quality-icon">${userData.airQuality.icon}</div>
            <div class="air-quality-info">
                <div class="air-quality-value" style="color: ${userData.airQuality.color}">
                    ${userData.airQuality.index}/6
                </div>
                <div class="air-quality-label">Qualité de l'air : ${userData.airQuality.label}</div>
                <div class="air-quality-details">
                    Indice ATMO Grand Est pour ${cityName} (${userData.airQuality.date})<br>
                    1-2 : Bon, 3-4 : Moyen/Dégradé, 5-6 : Mauvais
                </div>
            </div>
        `;

    } catch (error) {
        userData.airQuality = {
            index: 2,
            label: 'Données indisponibles',
            icon: '❓',
            color: '#999'
        };
        airQualityPanel.innerHTML = '<div class="error">❌ Impossible de charger les données de qualité de l\'air</div>';
    }
}

// STATIONS VELOLIB
async function loadVelolibStations() {
    try {
        const stationInfoResponse = await fetch(CONFIG.apis.velolibStationInfo);
        if (!stationInfoResponse.ok) {
            throw new Error(`Erreur HTTP station info: ${stationInfoResponse.status}`);
        }
        const stationInfo = await stationInfoResponse.json();

        //statut des stations (vélos disponibles, places, etc.)
        const stationStatusResponse = await fetch(CONFIG.apis.velolibStationStatus);
        if (!stationStatusResponse.ok) {
            throw new Error(`Erreur HTTP station status: ${stationStatusResponse.status}`);
        }
        const stationStatus = await stationStatusResponse.json();

        //map pour accès rapide aux statuts par station_id
        const statusMap = {};
        if (stationStatus.data && stationStatus.data.stations) {
            stationStatus.data.stations.forEach(station => {
                statusMap[station.station_id] = station;
            });
        }

        userData.stations = [];

        if (stationInfo.data && stationInfo.data.stations) {
            stationInfo.data.stations.forEach(station => {
                const status = statusMap[station.station_id] || {};

                userData.stations.push({
                    id: station.station_id,
                    name: station.name,
                    latitude: station.lat,
                    longitude: station.lon,
                    bikes: status.num_bikes_available || 0,
                    stands: status.num_docks_available || 0,
                    capacity: station.capacity || 0,
                    isInstalled: status.is_installed === 1,
                    isRenting: status.is_renting === 1,
                    isReturning: status.is_returning === 1
                });
            });
        }

        displayStationsOnMap();
        updateStatistics();

    } catch (error) {
        displayError('Impossible de charger les stations VeloLib: ' + error.message);
        userData.stations = [];
        updateStatistics();
    }
}

function displayStationsOnMap() {
    if (!map) return;
    stationMarkers.forEach(marker => map.removeLayer(marker));
    stationMarkers = [];

    userData.stations.forEach(station => {
        const marker = L.marker([station.latitude, station.longitude], {
            icon: L.icon({
                iconUrl: 'https://raw.githubusercontent.com/pointhi/leaflet-color-markers/master/img/marker-icon-2x-green.png',
                shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/images/marker-shadow.png',
                iconSize: [25, 41],
                iconAnchor: [12, 41],
                popupAnchor: [1, -34],
                shadowSize: [41, 41]
            })
        }).addTo(map);

        marker.bindPopup(`
            <div class="popup-title">🚲 ${station.name}</div>
            <div class="popup-info">
                <span class="popup-label">Vélos disponibles :</span>
                <span class="popup-value bikes">${station.bikes}</span>
            </div>
            <div class="popup-info">
                <span class="popup-label">Places libres :</span>
                <span class="popup-value stands">${station.stands}</span>
            </div>
        `);

        stationMarkers.push(marker);
    });
}


function updateStatistics() {
    const totalStations = userData.stations.length;
    const totalBikes = userData.stations.reduce((sum, station) => sum + station.bikes, 0);
    const totalStands = userData.stations.reduce((sum, station) => sum + station.stands, 0);

    document.getElementById('total-stations').textContent = totalStations;
    document.getElementById('total-bikes').textContent = totalBikes;
    document.getElementById('total-stands').textContent = totalStands;
}

// LOGIQUE DE DÉCISION
/**
 * Génère une recommandation personnalisée pour l'usage du vélo en fonction de 3 critères :
 * 
 * 1. DISPONIBILITÉ DES VÉLOS (critère bloquant)
 *    - Si aucun vélo disponible → Recommandation négative
 * 
 * 2. MÉTÉO
 *    - Pas de pluie
 *    - Température entre 5°C et 30°C
 *    - Vent inférieur à 25 km/h
 * 
 * 3. QUALITÉ DE L'AIR 
 *    - Indice ATMO ≤ 3/6 (Bon ou Moyen)
 * 
 * LOGIQUE DE DÉCISION EN CASCADE :
 *    MAUVAIS Aucun vélo → "Réessayez plus tard"
 *    MAUVAIS Mauvaise météo ET mauvais air → "Préférez un autre moyen de transport"
 *    PRATICABLE  Mauvaise météo SEULEMENT → "Utilisez avec précaution"
 *    PRATICABLE  Mauvais air SEULEMENT → "Privilégiez les trajets courts"
 *    BIEN Tous les critères OK → "Conditions idéales"
 */
function generateRecommendation() {
    const recommendationDiv = document.getElementById('recommendation');

    const goodWeather = !userData.weather.rain &&
        userData.weather.temperature > 5 &&
        userData.weather.temperature < 30 &&
        userData.weather.wind < 25;

    const goodAirQuality = userData.airQuality.index <= 3;
    const totalBikes = userData.stations.reduce((sum, station) => sum + station.bikes, 0);
    const bikesAvailable = totalBikes > 0;

    let recommendation = '';
    let cssClass = '';


    if (!bikesAvailable || totalBikes === 0) {
        recommendation = `❌ Aucun vélo disponible pour le moment. Réessayez plus tard ou utilisez un autre moyen de transport.`;
        cssClass = 'negative';
    } else if (!goodWeather && !goodAirQuality) {
        recommendation = `❌ Conditions défavorables : ${userData.weather.rain ? 'pluie' : 'vent fort'} et qualité de l'air ${userData.airQuality.label.toLowerCase()}. Préférez un autre moyen de transport.`;
        cssClass = 'negative';
    } else if (!goodWeather) {
        const reason = userData.weather.rain ? 'Il pleut' :
            userData.weather.temperature <= 5 ? 'Il fait trop froid' :
                userData.weather.temperature >= 30 ? 'Il fait trop chaud' : 'Le vent est fort';
        recommendation = `⚠️ Conditions météo défavorables : ${reason} (${userData.weather.temperature}°C, vent ${userData.weather.wind} km/h). Utilisez un vélo avec précaution.`;
        cssClass = 'warning';
    } else if (!goodAirQuality) {
        recommendation = `⚠️ Qualité de l'air ${userData.airQuality.label.toLowerCase()} (${userData.airQuality.index}/6). L'usage du vélo reste possible mais privilégiez les trajets courts.`;
        cssClass = 'warning';
    } else {
        recommendation = `✅ Conditions idéales ! Météo favorable (${userData.weather.temperature}°C), qualité de l'air ${userData.airQuality.label.toLowerCase()} et ${totalBikes} vélos disponibles. C'est le moment parfait pour utiliser un VeloLib ! 🚲`;
        cssClass = 'positive';
    }

    recommendationDiv.innerHTML = recommendation;
    recommendationDiv.className = cssClass;
}

// GESTION DES ERREURS
function displayError(message) {
    const errorDiv = document.createElement('div');
    errorDiv.className = 'error';
    errorDiv.innerHTML = `
        <div class="error-icon">⚠️</div>
        <p>${message}</p>
    `;

    document.querySelector('main').prepend(errorDiv);
}

// AFFICHAGE DES LIENS DES APIs
function displayApiLinks() {
    const apiList = document.getElementById('api-list');

    const links = [
        { name: 'Géolocalisation IP', url: 'https://ip-api.com/' },
        { name: 'VeloLib Nancy - GBFS', url: 'https://api.cyclocity.fr/contracts/nancy/gbfs/gbfs.json' },
        { name: 'Météo InfoClimat', url: 'https://www.infoclimat.fr/' },
        { name: 'Qualité de l\'air ATMO Grand Est', url: 'https://www.atmo-grandest.eu/' }
    ];

    links.forEach(link => {
        const li = document.createElement('li');
        li.innerHTML = `<strong>${link.name} :</strong> <a href="${link.url}" target="_blank">${link.url}</a>`;
        apiList.appendChild(li);
    });
}
