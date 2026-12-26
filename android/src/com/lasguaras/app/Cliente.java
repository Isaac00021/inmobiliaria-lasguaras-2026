package com.lasguaras.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobScheduler;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.net.Uri;

import org.json.JSONObject;

import java.io.BufferedReader;
import java.io.InputStreamReader;
import java.net.HttpURLConnection;
import java.net.URL;
import java.text.ParsePosition;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Date;
import java.util.List;
import java.util.Locale;
import java.util.TimeZone;

/** Avisos para clientes: respuestas en el chat y cambios en su visita. */
final class Cliente {
    private static final String SITIO = "https://inmobiliarialasguaras.netlify.app/";
    private static final long DIA = 24 * 60 * 60 * 1000L;

    private static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("cliente", Context.MODE_PRIVATE);
    }

    private static List<String> ids(Context c) {
        String guardados = prefs(c).getString("ids", "");
        return new ArrayList<String>(guardados.length() == 0
            ? new ArrayList<String>() : Arrays.asList(guardados.split(",")));
    }

    // conexión al instante durante 12 horas desde lo último que mandó
    static boolean enVivo(Context c) {
        return !ids(c).isEmpty() && System.currentTimeMillis() - prefs(c).getLong("actividad", 0) < DIA / 2;
    }

    // revisión cada 15 minutos durante 30 días
    static boolean activo(Context c) {
        return !ids(c).isEmpty() && System.currentTimeMillis() - prefs(c).getLong("actividad", 0) < 30 * DIA;
    }

    /** "desde" es la hora del servidor de lo que envió: solo se avisa de lo posterior. */
    static synchronized void seguir(Context c, String id, String desde) {
        if (id == null || !id.matches("[0-9a-f-]{36}")) return;
        long hora;
        try {
            hora = Long.parseLong(desde);
        } catch (NumberFormatException e) {
            return;
        }
        List<String> lista = ids(c);
        lista.remove(id);
        lista.add(id);
        while (lista.size() > 5) lista.remove(0);
        StringBuilder juntos = new StringBuilder();
        for (String uno : lista) juntos.append(juntos.length() > 0 ? "," : "").append(uno);
        SharedPreferences p = prefs(c);
        SharedPreferences.Editor e = p.edit().putString("ids", juntos.toString())
            .putLong("actividad", System.currentTimeMillis())
            .putLong("r:" + id, Math.max(hora, p.getLong("r:" + id, 0)));
        if (!p.contains("v:" + id)) e.putLong("v:" + id, hora);
        e.apply();
    }

    /** Al entrar como administrador: este teléfono deja de ser de un cliente. */
    static void olvidar(Context c) {
        for (String id : ids(c)) {
            try {
                recordar(c, id, null);
            } catch (Exception e) {
                // no había recordatorio
            }
        }
        prefs(c).edit().clear().apply();
    }

    /** Muestra las novedades y devuelve los canales a escuchar, separados por coma. Lanza si no hay conexión. */
    static synchronized String revisar(Context c) throws Exception {
        if (!activo(c)) {
            prefs(c).edit().clear().apply();
            if (Sesion.clave(c).length() == 0) {
                ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).cancel(1);
            }
            return "";
        }
        StringBuilder canales = new StringBuilder();
        for (String id : ids(c)) {
            HttpURLConnection http = (HttpURLConnection) new URL(SITIO + "api/chat?aviso=" + Uri.encode(id)).openConnection();
            http.setConnectTimeout(15000);
            http.setReadTimeout(30000);
            try {
                int estado = http.getResponseCode();
                if (estado == 404) { // la conversación se borró
                    recordar(c, id, null);
                    continue;
                }
                if (estado != 200) throw new Exception("aviso " + estado);
                BufferedReader lector = new BufferedReader(new InputStreamReader(http.getInputStream(), "UTF-8"));
                JSONObject dato = new JSONObject(lector.readLine());
                String canal = dato.optString("canal");
                if (canal.length() > 0) canales.append(canales.length() > 0 ? "," : "").append(Uri.encode(canal));
                novedades(c, id, dato);
            } finally {
                http.disconnect();
            }
        }
        return canales.toString();
    }

    private static void novedades(Context c, String id, JSONObject dato) throws Exception {
        SharedPreferences p = prefs(c);
        long respuesta = dato.optLong("respuesta");
        if (respuesta > p.getLong("r:" + id, 0)) {
            avisar(c, id.hashCode(), "Las Guaras te respondió", "Tocá para ver el mensaje", SITIO + "?chat=1");
            p.edit().putLong("r:" + id, respuesta).apply();
        }
        long cambio = dato.optLong("visitaAt");
        JSONObject visita = dato.optJSONObject("visita");
        recordar(c, id, visita);
        if (visita != null && cambio > p.getLong("v:" + id, 0)) {
            String fecha = visita.optString("date");
            String cuando = (fecha.length() == 10 ? fecha.substring(8) + "/" + fecha.substring(5, 7) : fecha)
                + " a las " + visita.optString("time");
            boolean si = visita.optBoolean("confirmada");
            avisar(c, id.hashCode() + 1, si ? "Tu visita quedó confirmada" : "Te proponemos otra hora para tu visita",
                si ? "Te esperamos el " + cuando : "El " + cuando + ". Te escribimos para confirmarlo", SITIO);
            p.edit().putLong("v:" + id, cambio).apply();
        }
    }

    /** Deja puesto el aviso de un día antes de la visita confirmada, o lo quita. */
    private static void recordar(Context c, String id, JSONObject visita) throws Exception {
        boolean confirmada = visita != null && visita.optBoolean("confirmada");
        String hora = confirmada ? visita.optString("time") : "";
        Intent i = new Intent(c, Recordatorio.class).setData(Uri.parse("recordatorio:" + id)).putExtra("hora", hora);
        PendingIntent alarma = PendingIntent.getBroadcast(c, 0, i, 0x04000000 | PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (!confirmada) {
            am.cancel(alarma);
            return;
        }
        SimpleDateFormat formato = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
        formato.setTimeZone(TimeZone.getTimeZone("America/Tegucigalpa"));
        Date inicio = formato.parse(visita.optString("date") + " " + hora, new ParsePosition(0));
        // confirmada con menos de un día: ya lo sabe por el aviso de confirmación
        if (inicio != null && inicio.getTime() - DIA > System.currentTimeMillis()) {
            Agenda.poner(am, inicio.getTime() - DIA, alarma);
        }
    }

    static void recordatorio(Context c, int numero, String hora) throws Exception {
        avisar(c, numero, "Mañana es tu visita", "Te esperamos a las " + hora, SITIO);
    }

    private static void avisar(Context c, int numero, String titulo, String texto, String abrir) throws Exception {
        Notification.Builder aviso = Avisos.base(c, "respuestas", "Respuestas de Las Guaras", 4);
        aviso.setContentIntent(PendingIntent.getActivity(c, 1,
                new Intent(Intent.ACTION_VIEW, Uri.parse(abrir), c, MainActivity.class)
                    .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
                0x04000000 /* FLAG_IMMUTABLE */))
            .setSmallIcon(Avisos.icono(c, "ic_aviso"))
            .setLargeIcon(android.graphics.BitmapFactory.decodeResource(c.getResources(), Avisos.icono(c, "logo_aviso")))
            .setColor(0xFFE4231C)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setAutoCancel(true)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(numero, aviso.build());
    }
}
