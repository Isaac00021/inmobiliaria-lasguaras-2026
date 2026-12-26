package com.lasguaras.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Vuelve a escuchar avisos al encender el teléfono o actualizar la app. */
public class AlEncender extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        if (Sesion.clave(c).length() == 0) return;
        Avisos.programar(c);
        Escucha.iniciar(c);
    }
}
