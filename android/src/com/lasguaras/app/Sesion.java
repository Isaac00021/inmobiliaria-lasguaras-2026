package com.lasguaras.app;

import android.content.Context;
import android.content.SharedPreferences;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import android.util.Base64;

import java.security.KeyStore;

import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/** Sesión del administrador, cifrada con una llave que no sale del teléfono (Android Keystore). */
final class Sesion {
    private static final String ALIAS = "lasguaras_sesion";

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences("sesion", Context.MODE_PRIVATE);
    }

    static void guardar(Context c, String clave, String dispositivo) {
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.ENCRYPT_MODE, llave());
            byte[] datos = cipher.doFinal(clave.getBytes("UTF-8"));
            prefs(c).edit()
                .putString("iv", Base64.encodeToString(cipher.getIV(), Base64.NO_WRAP))
                .putString("clave", Base64.encodeToString(datos, Base64.NO_WRAP))
                .putString("dispositivo", dispositivo)
                .apply();
        } catch (Exception e) {
            borrar(c); // si no se puede cifrar, no se guarda nada
        }
    }

    /** Devuelve "" si no hay sesión guardada. */
    static String clave(Context c) {
        SharedPreferences p = prefs(c);
        String datos = p.getString("clave", null);
        if (datos == null) return "";
        try {
            Cipher cipher = Cipher.getInstance("AES/GCM/NoPadding");
            cipher.init(Cipher.DECRYPT_MODE, llave(),
                new GCMParameterSpec(128, Base64.decode(p.getString("iv", ""), Base64.NO_WRAP)));
            return new String(cipher.doFinal(Base64.decode(datos, Base64.NO_WRAP)), "UTF-8");
        } catch (Exception e) {
            borrar(c);
            return "";
        }
    }

    static void borrar(Context c) {
        prefs(c).edit().clear().apply();
    }

    private static SecretKey llave() throws Exception {
        KeyStore store = KeyStore.getInstance("AndroidKeyStore");
        store.load(null);
        if (store.containsAlias(ALIAS)) return (SecretKey) store.getKey(ALIAS, null);
        KeyGenerator generator = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, "AndroidKeyStore");
        generator.init(new KeyGenParameterSpec.Builder(ALIAS, KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT)
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .build());
        return generator.generateKey();
    }
}
