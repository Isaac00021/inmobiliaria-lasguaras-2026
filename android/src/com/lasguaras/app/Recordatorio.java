package com.lasguaras.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Suena un día antes de la visita de un cliente. */
public class Recordatorio extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        try {
            Cliente.recordatorio(c, intent.getDataString().hashCode(), intent.getStringExtra("hora"));
        } catch (Exception e) {
            android.util.Log.w("LasGuaras", "No se pudo mostrar el recordatorio", e);
        }
    }
}
