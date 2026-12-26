package com.lasguaras.app;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.widget.Toast;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/** Descarga la APK nueva y se la entrega a Android para instalarla, sin salir de la app. */
public class Actualizador extends BroadcastReceiver {
    private static final String APK = "https://inmobiliarialasguaras.netlify.app/LasGuaras.apk";
    private static volatile boolean ocupado;

    static void iniciar(final Activity actividad) {
        if (ocupado) return;
        ocupado = true;
        mensaje(actividad, "Descargando la actualización...");
        final Context c = actividad.getApplicationContext();
        new Thread(new Runnable() {
            @Override public void run() {
                PackageInstaller instalador = c.getPackageManager().getPackageInstaller();
                PackageInstaller.Session sesion = null;
                HttpURLConnection con = null;
                try {
                    con = (HttpURLConnection) new URL(APK + "?t=" + System.currentTimeMillis()).openConnection();
                    con.setConnectTimeout(20000);
                    con.setReadTimeout(30000);
                    if (con.getResponseCode() != 200) throw new Exception("Respuesta " + con.getResponseCode());
                    PackageInstaller.SessionParams datos =
                        new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
                    // solo se puede instalar encima de esta misma app; Android además exige la misma firma
                    datos.setAppPackageName(c.getPackageName());
                    int id = instalador.createSession(datos);
                    sesion = instalador.openSession(id);
                    InputStream entra = con.getInputStream();
                    OutputStream sale = sesion.openWrite("app", 0, -1);
                    byte[] trozo = new byte[32768];
                    int n;
                    while ((n = entra.read(trozo)) != -1) sale.write(trozo, 0, n);
                    sesion.fsync(sale);
                    sale.close();
                    entra.close();
                    // 0x02000000 = FLAG_MUTABLE: Android agrega ahí el resultado
                    PendingIntent aviso = PendingIntent.getBroadcast(c, id, new Intent(c, Actualizador.class),
                        PendingIntent.FLAG_UPDATE_CURRENT | 0x02000000);
                    sesion.commit(aviso.getIntentSender());
                    sesion.close();
                } catch (Exception e) {
                    android.util.Log.w("LasGuaras", "No se pudo actualizar", e);
                    if (sesion != null) sesion.abandon();
                    actividad.runOnUiThread(new Runnable() {
                        @Override public void run() {
                            mensaje(actividad, "No se pudo descargar. Revisá tu internet e intentá de nuevo.");
                        }
                    });
                } finally {
                    if (con != null) con.disconnect();
                    ocupado = false;
                }
            }
        }).start();
    }

    private static void mensaje(Context c, String texto) {
        Toast.makeText(c, texto, Toast.LENGTH_LONG).show();
    }

    @Override
    public void onReceive(Context c, Intent intent) {
        int estado = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (estado == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            // Android siempre pide que la persona confirme la instalación
            Intent confirmar = (Intent) intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirmar != null) c.startActivity(confirmar.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK));
        } else if (estado != PackageInstaller.STATUS_SUCCESS && estado != PackageInstaller.STATUS_FAILURE_ABORTED) {
            mensaje(c, "No se pudo instalar la actualización");
        }
    }
}
