package com.lasguaras.app;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.SimpleDateFormat;
import java.util.HashSet;
import java.util.Locale;
import java.util.Set;
import java.util.TimeZone;

/** Recordatorios de las visitas confirmadas: un día antes y una hora antes. */
public class Agenda extends BroadcastReceiver {
    private static final long HORA = 60 * 60 * 1000L;

    private static PendingIntent alarma(Context c, String clave, String texto) {
        Intent i = new Intent(c, Agenda.class).setData(Uri.parse("visita:" + clave)).putExtra("texto", texto);
        return PendingIntent.getBroadcast(c, 0, i, 0x04000000 | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** Se llama con la lista de conversaciones; pone las alarmas vigentes y quita las que sobran. */
    static void programar(Context c, JSONArray lista) throws Exception {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        SimpleDateFormat formato = new SimpleDateFormat("yyyy-MM-dd HH:mm", Locale.US);
        formato.setTimeZone(TimeZone.getTimeZone("America/Tegucigalpa"));
        Set<String> nuevas = new HashSet<String>();
        long ahora = System.currentTimeMillis();
        for (int n = 0; n < lista.length(); n++) {
            JSONObject conv = lista.getJSONObject(n);
            JSONObject v = conv.optJSONObject("visit");
            if (v == null || !v.optBoolean("confirmada") || "cerrado".equals(conv.optString("estado"))) continue;
            String hora = v.optString("time");
            long cuando = formato.parse(v.optString("date") + " " + hora).getTime();
            long[] antes = { 24 * HORA, HORA };
            String[] textos = { "Tenés una visita mañana a las " + hora, "Tenés una visita en una hora (" + hora + ")" };
            for (int k = 0; k < 2; k++) {
                if (cuando - antes[k] <= ahora) continue;
                String clave = conv.optString("id") + "/" + v.optString("date") + "/" + hora + "/" + k;
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, cuando - antes[k], alarma(c, clave, textos[k]));
                nuevas.add(clave);
            }
        }
        for (String vieja : Sesion.prefs(c).getStringSet("alarmas", new HashSet<String>())) {
            if (!nuevas.contains(vieja)) am.cancel(alarma(c, vieja, ""));
        }
        Sesion.prefs(c).edit().putStringSet("alarmas", nuevas).apply();
    }

    static void cancelar(Context c) {
        try {
            programar(c, new JSONArray());
        } catch (Exception e) {
            // no había alarmas que quitar
        }
    }

    // El aviso no lleva nombres: se puede ver con la pantalla bloqueada
    @Override
    public void onReceive(Context c, Intent intent) {
        if (Sesion.clave(c).length() == 0) return;
        try {
            Notification.Builder aviso = Avisos.base(c, "visitas", "Recordatorios de visitas", 4);
            aviso.setSmallIcon(Avisos.icono(c, "ic_aviso"))
                .setLargeIcon(android.graphics.BitmapFactory.decodeResource(c.getResources(), Avisos.icono(c, "logo_aviso")))
                .setColor(0xFFE4231C)
                .setContentTitle("Las Guaras: recordatorio de visita")
                .setContentText(intent.getStringExtra("texto"))
                .setAutoCancel(true)
                .setPriority(Notification.PRIORITY_HIGH)
                .setDefaults(Notification.DEFAULT_ALL);
            ((NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE))
                .notify(intent.getDataString().hashCode(), aviso.build());
        } catch (Exception e) {
            android.util.Log.w("LasGuaras", "No se pudo mostrar el recordatorio", e);
        }
    }
}
