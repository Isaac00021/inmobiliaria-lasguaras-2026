package com.lasguaras.app;

import android.content.Context;
import android.content.Intent;
import android.graphics.drawable.Icon;
import android.net.Uri;
import android.os.Build;
import android.util.Log;

import java.util.ArrayList;
import java.util.List;

/**
 * Accesos directos del administrador al mantener presionado el ícono (Android 7.1 o más).
 * Se usa reflexión porque la app se compila con el android.jar de la API 23, anterior a esta función.
 */
final class Atajos {
    static void actualizar(Context c) {
        if (Build.VERSION.SDK_INT < 25) return;
        try {
            List<Object> lista = new ArrayList<Object>();
            if (Sesion.clave(c).length() > 0) {
                lista.add(crear(c, "agenda", "Agenda"));
                lista.add(crear(c, "nueva", "Nueva propiedad"));
            }
            Class<?> tipo = Class.forName("android.content.pm.ShortcutManager");
            Object gestor = Context.class.getMethod("getSystemService", Class.class).invoke(c, tipo);
            tipo.getMethod("setDynamicShortcuts", List.class).invoke(gestor, lista);
        } catch (Exception e) {
            Log.w("LasGuaras", "No se pudieron poner los accesos directos", e);
        }
    }

    private static Object crear(Context c, String id, String nombre) throws Exception {
        Intent abrir = new Intent(Intent.ACTION_VIEW,
            Uri.parse("https://inmobiliarialasguaras.netlify.app/?atajo=" + id), c, MainActivity.class);
        Class<?> tipo = Class.forName("android.content.pm.ShortcutInfo$Builder");
        Object b = tipo.getConstructor(Context.class, String.class).newInstance(c, id);
        tipo.getMethod("setShortLabel", CharSequence.class).invoke(b, nombre);
        tipo.getMethod("setIcon", Icon.class).invoke(b, Icon.createWithResource(c, c.getResources().getIdentifier("ic_launcher", "mipmap", c.getPackageName())));
        tipo.getMethod("setIntent", Intent.class).invoke(b, abrir);
        return tipo.getMethod("build").invoke(b);
    }
}
