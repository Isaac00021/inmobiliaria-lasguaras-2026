package com.lasguaras.app;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.job.JobInfo;
import android.app.job.JobParameters;
import android.app.job.JobScheduler;
import android.app.job.JobService;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.os.PowerManager;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Notificaciones propias. Lo instantáneo llega por Escucha; esto revisa además cada 15 minutos
 * (el mínimo que permite Android) como respaldo. Solo funciona con la sesión de administrador iniciada.
 */
public class Avisos extends JobService {
    private static final int TRABAJO = 1;
    private static final String CANAL = "clientes";
    private static final String CHAT = "https://inmobiliarialasguaras.netlify.app/api/chat?list=1";

    static void programar(Context c) {
        JobScheduler jobs = (JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE);
        // si ya está programado no se reinicia, para no atrasar la siguiente revisión
        for (JobInfo job : jobs.getAllPendingJobs()) if (job.getId() == TRABAJO) return;
        jobs.schedule(new JobInfo.Builder(TRABAJO, new ComponentName(c, Avisos.class))
            .setRequiredNetworkType(JobInfo.NETWORK_TYPE_ANY)
            .setPeriodic(15 * 60 * 1000L)
            .setPersisted(true)
            .build());
    }

    static void cancelar(Context c) {
        Agenda.cancelar(c);
        ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).cancel(TRABAJO);
        NotificationManager avisos = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        for (int numero : new int[] { TRABAJO, 4, 5, 8, 9 }) avisos.cancel(numero);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override public void run() {
                revisarSinFallar(Avisos.this);
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }

    // revisa ya mismo, sin esperar a que Android le dé turno a un trabajo
    static void sincronizar(Context contexto) {
        final Context c = contexto.getApplicationContext();
        final PowerManager.WakeLock despierto = ((PowerManager) c.getSystemService(Context.POWER_SERVICE))
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "lasguaras:agenda");
        despierto.acquire(60000);
        new Thread(new Runnable() {
            @Override public void run() {
                revisarSinFallar(c);
                if (despierto.isHeld()) despierto.release();
            }
        }).start();
    }

    // de a una, para que dos revisiones no se pisen las alarmas
    private static synchronized void revisarSinFallar(Context c) {
        try {
            revisar(c);
        } catch (Exception e) {
            // sin conexión o respuesta rara: se revisa en la siguiente vuelta
        }
    }

    private static void revisar(Context c) throws Exception {
        String clave = Sesion.clave(c);
        if (clave.length() == 0) { // es un cliente
            if (Cliente.enVivo(c)) Escucha.iniciar(c);
            Cliente.revisar(c);
            return;
        }
        Escucha.iniciar(c); // por si el teléfono había cerrado la escucha

        HttpURLConnection http = (HttpURLConnection) new URL(CHAT).openConnection();
        http.setConnectTimeout(15000);
        http.setReadTimeout(30000);
        http.setRequestProperty("x-admin-password", clave);
        http.setRequestProperty("x-device-token", Sesion.prefs(c).getString("dispositivo", ""));
        try {
            int estado = http.getResponseCode();
            if (estado == 401) { // cambió la contraseña o se quitó este teléfono
                Sesion.borrar(c);
                cancelar(c);
                Escucha.detener(c);
                return;
            }
            if (estado != 200) return;

            InputStream in = http.getInputStream();
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
            in.close();

            JSONArray lista = new JSONArray(bytes.toString("UTF-8"));
            Agenda.programar(c, lista);
            long avisado = Sesion.prefs(c).getLong("avisado", 0);
            long ultimo = avisado;
            int esperando = 0;
            String tipo = "chat";
            for (int i = 0; i < lista.length(); i++) {
                JSONObject conv = lista.getJSONObject(i);
                boolean paraAsesor = conv.optBoolean("needsHuman") || !"ai".equals(conv.optString("mode"));
                if (!conv.optBoolean("unread") || !paraAsesor) continue;
                esperando++;
                long llego = conv.optLong("lastClientAt");
                if (llego > ultimo) {
                    ultimo = llego;
                    JSONObject visita = conv.optJSONObject("visit");
                    tipo = visita != null && !visita.optBoolean("confirmada") ? "visita"
                        : conv.optBoolean("form") && visita == null ? "contacto" : "chat";
                }
            }
            if (ultimo > avisado) {
                notificarTipo(c, tipo, esperando == 1 ? "1 conversación sin leer" : esperando + " conversaciones sin leer");
                Sesion.prefs(c).edit().putLong("avisado", ultimo).apply();
            }
        } finally {
            http.disconnect();
        }
    }

    static Notification.Builder base(Context c, String id, String nombre, int importancia) throws Exception {
        Notification.Builder aviso = new Notification.Builder(c);
        if (Build.VERSION.SDK_INT >= 26) {
            // Los canales son de Android 8; se usan por reflexión porque se compila con el SDK 23
            Class<?> canal = Class.forName("android.app.NotificationChannel");
            Object nuevo = canal.getConstructor(String.class, CharSequence.class, int.class)
                .newInstance(id, nombre, importancia);
            NotificationManager.class.getMethod("createNotificationChannel", canal)
                .invoke(c.getSystemService(Context.NOTIFICATION_SERVICE), nuevo);
            Notification.Builder.class.getMethod("setChannelId", String.class).invoke(aviso, id);
        }
        aviso.setContentIntent(abrir(c, ""));
        return aviso;
    }

    // abre la app en la parte del sitio que indique la ruta, por ejemplo "?abrir=agenda"
    static PendingIntent abrir(Context c, String ruta) {
        return PendingIntent.getActivity(c, 0,
            new Intent(Intent.ACTION_VIEW, Uri.parse("https://inmobiliarialasguaras.netlify.app/" + ruta), c, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            0x04000000 /* FLAG_IMMUTABLE */);
    }

    // sin clase R en la compilación: el recurso se busca por nombre
    static int icono(Context c, String nombre) {
        return c.getResources().getIdentifier(nombre, "drawable", c.getPackageName());
    }

    /** Cada tipo tiene su título y su categoría en los ajustes de Android. */
    static void notificarTipo(Context c, String tipo, String texto) throws Exception {
        if ("visita".equals(tipo)) {
            mostrar(c, 4, "solicitudes", "Solicitudes de visita", "Las Guaras: piden una visita",
                "Tocá y entrá a la agenda para confirmarla");
        } else if ("propietario".equals(tipo)) {
            mostrar(c, 7, "propietarios", "Propietarios", "Las Guaras: un propietario ofrece su casa",
                "Tocá para ver los datos y las fotos");
        } else if ("llamar".equals(tipo)) {
            mostrar(c, 8, "llamadas", "Llamadas pendientes", "Las Guaras: tenés clientes por llamar",
                "Tocá para ver a quiénes");
        } else if ("testimonio".equals(tipo)) {
            mostrar(c, 9, "testimonios", "Testimonios", "Las Guaras: nuevo testimonio",
                "Tocá para revisarlo en el Panel");
        } else if ("contacto".equals(tipo)) {
            mostrar(c, 5, "formularios", "Formulario de contacto", "Las Guaras: nuevo formulario de contacto",
                "Tocá para verlo");
        } else {
            mostrar(c, TRABAJO, CANAL, "Clientes esperando", "Las Guaras: un cliente espera respuesta",
                texto != null ? texto : "Tocá para contestarle en el chat");
        }
    }

    // El aviso no lleva nombres ni mensajes: se puede ver con la pantalla bloqueada
    static void mostrar(Context c, int numero, String canal, String nombre, String titulo, String texto)
            throws Exception {
        Notification.Builder aviso = base(c, canal, nombre, 4);
        boolean agenda = "visitas".equals(canal) || "solicitudes".equals(canal);
        aviso.setContentIntent(abrir(c, agenda ? "?abrir=agenda" : "propietarios".equals(canal) ? "?abrir=propietarios"
                : "llamadas".equals(canal) ? "?abrir=clientes" : "testimonios".equals(canal) ? "?abrir=panel" : "?abrir=chat"))
            .setSmallIcon(icono(c, "ic_aviso"))
            .setLargeIcon(android.graphics.BitmapFactory.decodeResource(c.getResources(), icono(c, "logo_aviso")))
            .setColor(0xFFE4231C)
            .setContentTitle(titulo)
            .setContentText(texto)
            .setAutoCancel(true)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).notify(numero, aviso.build());
    }
}
