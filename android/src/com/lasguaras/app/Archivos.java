package com.lasguaras.app;

import android.content.ContentProvider;
import android.content.ContentValues;
import android.content.Context;
import android.database.Cursor;
import android.database.MatrixCursor;
import android.net.Uri;
import android.os.ParcelFileDescriptor;

import java.io.File;
import java.io.FileNotFoundException;

/** Presta archivos temporales (fotos, PDF) a la cámara y a las apps con las que se comparte. */
public class Archivos extends ContentProvider {
    static File archivo(Context c, String nombre) {
        File carpeta = new File(c.getCacheDir(), "compartir");
        carpeta.mkdirs();
        // sin rutas: solo un nombre simple dentro de la carpeta
        return new File(carpeta, nombre.replaceAll("[^A-Za-z0-9._-]", "_").replaceAll("^\\.+", "_"));
    }

    static Uri uri(File f) {
        return Uri.parse("content://com.lasguaras.app.archivos/" + f.getName());
    }

    @Override public boolean onCreate() { return true; }

    @Override
    public ParcelFileDescriptor openFile(Uri uri, String modo) throws FileNotFoundException {
        int como = modo.contains("w")
            ? ParcelFileDescriptor.MODE_WRITE_ONLY | ParcelFileDescriptor.MODE_CREATE | ParcelFileDescriptor.MODE_TRUNCATE
            : ParcelFileDescriptor.MODE_READ_ONLY;
        return ParcelFileDescriptor.open(archivo(getContext(), uri.getLastPathSegment()), como);
    }

    @Override
    public Cursor query(Uri uri, String[] columnas, String s, String[] a, String o) {
        File f = archivo(getContext(), uri.getLastPathSegment());
        MatrixCursor c = new MatrixCursor(new String[] { "_display_name", "_size" });
        c.addRow(new Object[] { f.getName(), f.length() });
        return c;
    }

    @Override public String getType(Uri uri) {
        String n = uri.getLastPathSegment();
        return n.endsWith(".pdf") ? "application/pdf" : n.endsWith(".jpg") ? "image/jpeg" : "application/json";
    }
    @Override public Uri insert(Uri u, ContentValues v) { return null; }
    @Override public int delete(Uri u, String s, String[] a) { return 0; }
    @Override public int update(Uri u, ContentValues v, String s, String[] a) { return 0; }
}
