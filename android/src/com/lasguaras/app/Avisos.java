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
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * Notificaciones propias: cada 15 minutos (el mínimo que permite Android) revisa si hay
 * clientes esperando respuesta. Solo funciona con la sesión de administrador iniciada.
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

    // revisa de inmediato, por ejemplo al confirmar una visita
    static void revisarYa(Context c) {
        ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).schedule(
            new JobInfo.Builder(3, new ComponentName(c, Avisos.class)).setOverrideDeadline(1000).build());
    }

    static void cancelar(Context c) {
        Agenda.cancelar(c);
        ((JobScheduler) c.getSystemService(Context.JOB_SCHEDULER_SERVICE)).cancel(TRABAJO);
        ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE)).cancel(TRABAJO);
    }

    @Override
    public boolean onStartJob(final JobParameters params) {
        new Thread(new Runnable() {
            @Override public void run() {
                try {
                    revisar();
                } catch (Exception e) {
                    // sin conexión o respuesta rara: se revisa en la siguiente vuelta
                }
                jobFinished(params, false);
            }
        }).start();
        return true;
    }

    @Override
    public boolean onStopJob(JobParameters params) {
        return false;
    }

    private void revisar() throws Exception {
        String clave = Sesion.clave(this);
        if (clave.length() == 0) return;
        Escucha.iniciar(this); // por si el teléfono había cerrado la escucha

        HttpURLConnection http = (HttpURLConnection) new URL(CHAT).openConnection();
        http.setConnectTimeout(15000);
        http.setReadTimeout(30000);
        http.setRequestProperty("x-admin-password", clave);
        http.setRequestProperty("x-device-token", Sesion.prefs(this).getString("dispositivo", ""));
        try {
            int estado = http.getResponseCode();
            if (estado == 401) { // cambió la contraseña o se quitó este teléfono
                Sesion.borrar(this);
                cancelar(this);
                Escucha.detener(this);
                return;
            }
            if (estado != 200) return;

            InputStream in = http.getInputStream();
            ByteArrayOutputStream bytes = new ByteArrayOutputStream();
            byte[] buffer = new byte[4096];
            for (int n; (n = in.read(buffer)) > 0; ) bytes.write(buffer, 0, n);
            in.close();

            JSONArray lista = new JSONArray(bytes.toString("UTF-8"));
            Agenda.programar(this, lista);
            long avisado = Sesion.prefs(this).getLong("avisado", 0);
            long ultimo = avisado;
            int esperando = 0;
            for (int i = 0; i < lista.length(); i++) {
                JSONObject c = lista.getJSONObject(i);
                boolean paraAsesor = c.optBoolean("needsHuman") || !"ai".equals(c.optString("mode"));
                if (!c.optBoolean("unread") || !paraAsesor) continue;
                esperando++;
                ultimo = Math.max(ultimo, c.optLong("lastClientAt"));
            }
            if (ultimo > avisado) {
                notificar(esperando);
                Sesion.prefs(this).edit().putLong("avisado", ultimo).apply();
            }
        } finally {
            http.disconnect();
        }
    }

    // El aviso no lleva nombres ni mensajes: se puede ver con la pantalla bloqueada
    private void notificar(int esperando) throws Exception {
        notificar(this, esperando == 1 ? "1 conversación sin leer" : esperando + " conversaciones sin leer");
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
        aviso.setContentIntent(PendingIntent.getActivity(c, 0,
            new Intent(c, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK),
            0x04000000 /* FLAG_IMMUTABLE */));
        return aviso;
    }

    // sin clase R en la compilación: el recurso se busca por nombre
    static int icono(Context c, String nombre) {
        return c.getResources().getIdentifier(nombre, "drawable", c.getPackageName());
    }

    static void notificar(Context c, String texto) throws Exception {
        NotificationManager manager = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
        Notification.Builder aviso = base(c, CANAL, "Clientes esperando", 4);
        aviso.setSmallIcon(icono(c, "ic_aviso"))
            .setLargeIcon(android.graphics.BitmapFactory.decodeResource(c.getResources(), icono(c, "logo_aviso")))
            .setColor(0xFFE4231C)
            .setContentTitle("Las Guaras: un cliente espera respuesta")
            .setContentText(texto)
            .setAutoCancel(true)
            .setPriority(Notification.PRIORITY_HIGH)
            .setDefaults(Notification.DEFAULT_ALL);
        manager.notify(TRABAJO, aviso.build());
    }
}
