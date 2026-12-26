package com.lasguaras.app;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Vuelve a escuchar avisos al encender el teléfono o actualizar la app. */
public class AlEncender extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        boolean admin = Sesion.clave(c).length() > 0;
        if (!admin && !Cliente.activo(c)) return;
        try {
            Avisos.programar(c);
        } catch (RuntimeException e) {
            // sin la revisión periódica, la escucha al instante sigue funcionando
        }
        if (admin || Cliente.enVivo(c)) Escucha.iniciar(c);
    }
}
