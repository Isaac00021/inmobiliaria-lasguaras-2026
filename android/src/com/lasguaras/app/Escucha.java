package com.lasguaras.app;

import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;
import android.os.Build;
import android.os.IBinder;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Avisos al instante: mantiene una conexión abierta con el canal de ntfy al que ya publica la web.
 * No hace falta instalar la app de ntfy. Solo funciona con la sesión de administrador iniciada.
 */
public class Escucha extends Service {
    private static final int FIJA = 2;
    private static final String API = "https://inmobiliarialasguaras.netlify.app/api/chat?canal=1";

    private volatile boolean activo;
    private volatile HttpURLConnection conexion;
    private Thread hilo;

    static void iniciar(Context c) {
        Intent servicio = new Intent(c, Escucha.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) {
                Context.class.getMethod("startForegroundService", Intent.class).invoke(c, servicio);
            } else {
                c.startService(servicio);
            }
        } catch (Exception e) {
            // Android no deja iniciarlo desde segundo plano: queda la revisión cada 15 minutos
        }
    }

    static void detener(Context c) {
        c.stopService(new Intent(c, Escucha.class));
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        try {
            // Android exige una notificación fija mientras la conexión esté abierta
            startForeground(FIJA, Avisos.base(this, "escucha", "Conexión para avisos", 2)
                .setSmallIcon(Avisos.icono(this, "ic_aviso"))
                .setContentTitle("Las Guaras está esperando mensajes")
                .setOngoing(true)
                .build());
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (hilo == null) {
            activo = true;
            hilo = new Thread(new Runnable() {
                @Override public void run() { escuchar(); }
            });
            hilo.start();
        }
        return START_STICKY;
    }

    @Override
    public void onDestroy() {
        activo = false;
        if (hilo != null) hilo.interrupt();
        final HttpURLConnection abierta = conexion;
        // cerrar la conexión usa la red, así que no puede hacerse en el hilo principal
        if (abierta != null) new Thread(new Runnable() {
            @Override public void run() { abierta.disconnect(); }
        }).start();
        super.onDestroy();
    }

    private void escuchar() {
        String canal = null;
        String agenda = "";
        long espera = 5000;
        while (activo) {
            try {
                if (canal == null) {
                    JSONObject canales = pedirCanal();
                    if (canales == null || canales.getString("canal").length() == 0) { // sin sesión o sin NTFY_TEMA
                        stopSelf();
                        return;
                    }
                    canal = canales.getString("canal");
                    agenda = canales.optString("agenda");
                }
                // "since" recupera lo que llegó mientras no había conexión
                String desde = Sesion.prefs(this).getString("ultimoId", "");
                String url = "https://ntfy.sh/" + Uri.encode(canal)
                    + (agenda.length() > 0 ? "," + Uri.encode(agenda) : "") + "/json"
                    + (desde.length() > 0 ? "?since=" + Uri.encode(desde) : "");
                HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
                conexion = http;
                http.setConnectTimeout(15000);
                http.setReadTimeout(120000); // ntfy manda una señal cada 45 s aprox.
                try {
                    if (http.getResponseCode() != 200) throw new Exception("ntfy " + http.getResponseCode());
                    BufferedReader lector = new BufferedReader(new InputStreamReader(http.getInputStream(), "UTF-8"));
                    String linea;
                    Avisos.sincronizar(this); // al conectar: pone al día las visitas
                    while (activo && (linea = lector.readLine()) != null) {
                        espera = 5000;
                        JSONObject evento = new JSONObject(linea);
                        if ("message".equals(evento.optString("event"))) recibir(evento, agenda);
                    }
                } finally {
                    http.disconnect();
                }
            } catch (Exception e) {
                // sin internet o conexión cortada: se vuelve a intentar
            }
            try {
                Thread.sleep(espera);
            } catch (InterruptedException e) {
                return;
            }
            espera = Math.min(espera * 2, 60000L);
        }
    }

    // El aviso no lleva datos del cliente: solo se mira de qué tipo es
    private void recibir(JSONObject evento, String agenda) throws Exception {
        if (!activo) return;
        SharedPreferences.Editor guardar = Sesion.prefs(this).edit().putString("ultimoId", evento.optString("id"));
        if (!agenda.equals(evento.optString("topic"))) {
            PowerManager energia = (PowerManager) getSystemService(POWER_SERVICE);
            energia.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lasguaras:aviso").acquire(5000);
            JSONArray etiquetas = evento.optJSONArray("tags");
            Avisos.notificarTipo(this, etiquetas == null ? "chat" : etiquetas.optString(0), null);
            // para que la revisión no lo repita
            guardar.putLong("avisado", System.currentTimeMillis());
        }
        guardar.apply();
        Avisos.sincronizar(this);
    }

    /** null si ya no hay sesión; lanza si no hay conexión. */
    private JSONObject pedirCanal() throws Exception {
        String clave = Sesion.clave(this);
        if (clave.length() == 0) return null;
        HttpURLConnection http = (HttpURLConnection) new URL(API).openConnection();
        http.setConnectTimeout(15000);
        http.setReadTimeout(30000);
        http.setRequestProperty("x-admin-password", clave);
        http.setRequestProperty("x-device-token", Sesion.prefs(this).getString("dispositivo", ""));
        try {
            int estado = http.getResponseCode();
            if (estado == 401) return null;
            if (estado != 200) throw new Exception("canal " + estado);
            BufferedReader lector = new BufferedReader(new InputStreamReader(http.getInputStream(), "UTF-8"));
            // si la web aún no está actualizada, la respuesta no es este objeto y se reintenta después
            JSONObject canales = new JSONObject(lector.readLine());
            canales.getString("canal");
            return canales;
        } finally {
            http.disconnect();
        }
    }
}
