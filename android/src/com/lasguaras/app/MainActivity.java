package com.lasguaras.app;

import android.app.Activity;
import android.app.AlertDialog;
import android.content.ActivityNotFoundException;
import android.content.DialogInterface;
import android.content.res.ColorStateList;
import android.content.Intent;
import android.content.pm.PackageManager;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.os.PowerManager;
import android.provider.Settings;
import android.util.Log;
import android.view.Gravity;
import android.view.View;
import android.widget.FrameLayout;
import android.widget.ProgressBar;
import android.webkit.JavascriptInterface;
import android.webkit.JsResult;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Toast;

/** Muestra el sitio publicado dentro de la app: la web y la app siempre tienen lo mismo. */
public class MainActivity extends Activity {
    private static final String HOST = "inmobiliarialasguaras.netlify.app";
    private static final String HOME = "https://" + HOST + "/";
    private static final int PICK_FILES = 1;
    private static final int TOMAR_FOTO = 3;
    private static final int GUARDAR = 4;
    private final java.util.ArrayList<Uri> tomadas = new java.util.ArrayList<Uri>();
    private java.io.File temporal;

    private WebView web;
    private ValueCallback<Uri[]> fileCallback;
    private View videoGrande; // video en pantalla completa
    private WebChromeClient.CustomViewCallback alCerrarVideo;

    @Override
    protected void onCreate(Bundle state) {
        super.onCreate(state);
        Atajos.actualizar(this);
        web = new WebView(this);
        // barra delgada arriba mientras carga la página
        final ProgressBar barra = new ProgressBar(this, null, android.R.attr.progressBarStyleHorizontal);
        barra.setMax(100);
        barra.setProgressTintList(ColorStateList.valueOf(0xFFE4231C));
        FrameLayout marco = new FrameLayout(this);
        marco.addView(web, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
        marco.addView(barra, new FrameLayout.LayoutParams(FrameLayout.LayoutParams.MATCH_PARENT,
            (int) (6 * getResources().getDisplayMetrics().density), Gravity.TOP));
        setContentView(marco);

        WebSettings s = web.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setAllowFileAccess(false);
        // deja sonar la animación de entrada sin tener que tocar la pantalla
        s.setMediaPlaybackRequiresUserGesture(false);
        // Solo el sitio propio carga dentro de la app (lo demás se abre fuera), así que solo él ve este puente
        web.addJavascriptInterface(new Puente(), "LasGuarasApp");

        web.setWebViewClient(new WebViewClient() {
            // WhatsApp, teléfono, correo y otros sitios se abren fuera de la app
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, String url) {
                Uri uri = Uri.parse(url);
                if ("https".equals(uri.getScheme()) && HOST.equals(uri.getHost())) return false;
                try {
                    startActivity(new Intent(Intent.ACTION_VIEW, uri));
                } catch (ActivityNotFoundException e) {
                    Toast.makeText(MainActivity.this, "No hay una app para abrir este enlace", Toast.LENGTH_SHORT).show();
                }
                return true;
            }

            // Sin internet: aviso con botón para reintentar
            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                view.loadDataWithBaseURL(null,
                    "<meta charset='utf-8'><meta name='viewport' content='width=device-width'>"
                    + "<body style='font-family:sans-serif;text-align:center;padding:80px 24px;color:#0B3D66'>"
                    + "<h2>Sin conexión</h2><p>Revisá tu internet e intentá de nuevo.</p>"
                    + "<p><a href='" + HOME + "' style='display:inline-block;background:#E4231C;color:#fff;"
                    + "padding:14px 28px;border-radius:99px;text-decoration:none'>Reintentar</a></p>",
                    "text/html", "utf-8", null);
            }
        });

        // Permite al administrador elegir fotos y muestra las ventanas de confirmación
        web.setWebChromeClient(new WebChromeClient() {
            @Override
            public void onShowCustomView(View vista, CustomViewCallback callback) {
                if (videoGrande != null) {
                    callback.onCustomViewHidden();
                    return;
                }
                videoGrande = vista;
                alCerrarVideo = callback;
                vista.setBackgroundColor(0xFF000000);
                ((FrameLayout) getWindow().getDecorView()).addView(vista, new FrameLayout.LayoutParams(
                    FrameLayout.LayoutParams.MATCH_PARENT, FrameLayout.LayoutParams.MATCH_PARENT));
                getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_FULLSCREEN
                    | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY);
            }

            @Override
            public void onHideCustomView() {
                cerrarVideo();
            }

            @Override
            public void onProgressChanged(WebView view, int avance) {
                barra.setProgress(avance);
                barra.setVisibility(avance < 100 ? View.VISIBLE : View.GONE);
            }

            // Ventana de confirmación (borrar propiedades y conversaciones)
            @Override
            public boolean onJsConfirm(WebView view, String url, String message, final JsResult result) {
                new AlertDialog.Builder(MainActivity.this)
                    .setMessage(message)
                    .setPositiveButton(android.R.string.ok, new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface d, int which) { result.confirm(); }
                    })
                    .setNegativeButton(android.R.string.cancel, new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface d, int which) { result.cancel(); }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override public void onCancel(DialogInterface d) { result.cancel(); }
                    })
                    .show();
                return true;
            }

            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (fileCallback != null) fileCallback.onReceiveValue(null);
                fileCallback = callback;
                String[] tipos = params.getAcceptTypes();
                if (tipos.length > 0 && tipos[0].startsWith("video")) {
                    galeria("video/*", false);
                    return true;
                }
                new AlertDialog.Builder(MainActivity.this)
                    .setItems(new String[] { "Tomar foto", "Elegir de la galería" }, new DialogInterface.OnClickListener() {
                        @Override public void onClick(DialogInterface d, int cual) {
                            if (cual == 0) { tomadas.clear(); tomarFoto(); }
                            else galeria("image/*", true);
                        }
                    })
                    .setOnCancelListener(new DialogInterface.OnCancelListener() {
                        @Override public void onCancel(DialogInterface d) { entregar(null); }
                    })
                    .show();
                return true;
            }

            private void galeria(String tipo, boolean varios) {
                Intent intent = new Intent(Intent.ACTION_GET_CONTENT);
                intent.addCategory(Intent.CATEGORY_OPENABLE);
                intent.setType(tipo);
                intent.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, varios);
                try {
                    startActivityForResult(intent, PICK_FILES);
                } catch (ActivityNotFoundException e) {
                    entregar(null);
                }
            }
        });

        if (state == null || web.restoreState(state) == null) web.loadUrl(linkFrom(getIntent()));
    }

    // Enlace con el que se abrió la app; solo se aceptan los del propio sitio
    private String linkFrom(Intent intent) {
        Uri uri = intent == null ? null : intent.getData();
        if (uri == null || !"https".equals(uri.getScheme()) || !HOST.equals(uri.getHost())) return HOME;
        // Enlace compartido /p/<id>: se abre directo la propiedad
        String path = uri.getPath();
        if (path != null && path.startsWith("/p/") && path.length() > 3) {
            return HOME + "?p=" + Uri.encode(path.substring(3));
        }
        return uri.toString();
    }

    private void entregar(Uri[] fotos) {
        if (fileCallback != null) fileCallback.onReceiveValue(fotos);
        fileCallback = null;
    }

    private void tomarFoto() {
        Uri destino = Archivos.uri(Archivos.archivo(this, "foto-" + System.currentTimeMillis() + ".jpg"));
        Intent camara = new Intent(android.provider.MediaStore.ACTION_IMAGE_CAPTURE)
            .putExtra(android.provider.MediaStore.EXTRA_OUTPUT, destino)
            .addFlags(Intent.FLAG_GRANT_WRITE_URI_PERMISSION | Intent.FLAG_GRANT_READ_URI_PERMISSION);
        camara.setClipData(android.content.ClipData.newRawUri("foto", destino));
        tomadas.add(destino);
        try {
            startActivityForResult(camara, TOMAR_FOTO);
        } catch (ActivityNotFoundException e) {
            entregar(null);
        }
    }

    private void despuesDeFoto(int result) {
        if (result != RESULT_OK) tomadas.remove(tomadas.size() - 1);
        if (result != RESULT_OK || tomadas.size() >= 15) {
            entregar(tomadas.isEmpty() ? null : tomadas.toArray(new Uri[0]));
            return;
        }
        new AlertDialog.Builder(this)
            .setMessage("Fotos tomadas: " + tomadas.size())
            .setCancelable(false)
            .setPositiveButton("Tomar otra", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) { tomarFoto(); }
            })
            .setNegativeButton("Listo", new DialogInterface.OnClickListener() {
                @Override public void onClick(DialogInterface d, int w) { entregar(tomadas.toArray(new Uri[0])); }
            })
            .show();
    }

    private void compartir(String mime, String texto) {
        Uri uri = Archivos.uri(temporal);
        Intent envio = new Intent(Intent.ACTION_SEND).setType(mime)
            .putExtra(Intent.EXTRA_STREAM, uri).putExtra(Intent.EXTRA_TEXT, texto)
            .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION);
        envio.setClipData(android.content.ClipData.newRawUri("archivo", uri));
        // Facebook no acepta texto de otras apps: queda copiado para pegarlo
        if (texto.length() > 0) {
            ((android.content.ClipboardManager) getSystemService(CLIPBOARD_SERVICE))
                .setPrimaryClip(android.content.ClipData.newPlainText("publicación", texto));
        }
        startActivity(Intent.createChooser(envio, "Compartir"));
    }

    private void guardarEn(Uri destino) {
        try {
            java.io.InputStream entra = new java.io.FileInputStream(temporal);
            java.io.OutputStream sale = getContentResolver().openOutputStream(destino);
            byte[] trozo = new byte[32768];
            int n;
            while ((n = entra.read(trozo)) != -1) sale.write(trozo, 0, n);
            sale.close();
            entra.close();
            Toast.makeText(this, "Archivo guardado", Toast.LENGTH_SHORT).show();
        } catch (Exception e) {
            Toast.makeText(this, "No se pudo guardar", Toast.LENGTH_LONG).show();
        }
    }

    /** Lo que la página puede pedirle a la app: recordar la sesión del administrador. */
    private class Puente {
        @JavascriptInterface
        public void guardarSesion(String clave, String dispositivo) {
            Sesion.guardar(MainActivity.this, clave, dispositivo);
            Atajos.actualizar(MainActivity.this);
            Cliente.olvidar(MainActivity.this);
            try {
                Avisos.programar(MainActivity.this);
            } catch (RuntimeException e) {
                Log.w("LasGuaras", "No se pudo programar la revisión de avisos", e);
            }
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    pedirPermisoDeAvisos();
                    Escucha.iniciar(MainActivity.this);
                    pedirSinAhorroDeBateria();
                    Avisos.sincronizar(MainActivity.this);
                }
            });
        }

        /** El cliente escribió o pidió visita: se le avisa cuando le respondan. */
        @JavascriptInterface
        public void seguirConversacion(String id, String desde) {
            if (Sesion.clave(MainActivity.this).length() > 0) return;
            Cliente.seguir(MainActivity.this, id, desde);
            if (!Cliente.activo(MainActivity.this)) return;
            try {
                Avisos.programar(MainActivity.this);
            } catch (RuntimeException e) {
                Log.w("LasGuaras", "No se pudo programar la revisión de avisos", e);
            }
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    pedirPermisoDeAvisos();
                    Escucha.iniciar(MainActivity.this);
                }
            });
        }

        @JavascriptInterface
        public void actualizarAgenda() {
            Avisos.sincronizar(MainActivity.this);
        }

        @JavascriptInterface
        public void probarAviso() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    pedirPermisoDeAvisos();
                    try {
                        Avisos.notificarTipo(MainActivity.this, "chat", "Prueba: las notificaciones funcionan");
                        Agenda.mostrar(MainActivity.this, 6, "Prueba: los recordatorios de visitas funcionan");
                    } catch (Exception e) {
                        Toast.makeText(MainActivity.this, "No se pudo mostrar el aviso", Toast.LENGTH_LONG).show();
                    }
                }
            });
        }

        // La página manda el archivo por partes: archivoNuevo, archivoParte (varias) y archivoListo
        @JavascriptInterface
        public void archivoNuevo(String nombre) {
            temporal = Archivos.archivo(MainActivity.this, nombre);
            temporal.delete();
        }

        @JavascriptInterface
        public boolean archivoParte(String base64) {
            try {
                java.io.FileOutputStream sale = new java.io.FileOutputStream(temporal, true);
                sale.write(android.util.Base64.decode(base64, android.util.Base64.DEFAULT));
                sale.close();
                return true;
            } catch (Exception e) {
                return false;
            }
        }

        @JavascriptInterface
        public void archivoListo(final String modo, final String mime, final String texto) {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    try {
                        if ("compartir".equals(modo)) compartir(mime, texto);
                        else startActivityForResult(new Intent(Intent.ACTION_CREATE_DOCUMENT)
                            .addCategory(Intent.CATEGORY_OPENABLE).setType(mime)
                            .putExtra(Intent.EXTRA_TITLE, temporal.getName()), GUARDAR);
                    } catch (ActivityNotFoundException e) {
                        Toast.makeText(MainActivity.this, "No hay una app para eso", Toast.LENGTH_LONG).show();
                    }
                }
            });
        }

        /** Descarga e instala la versión publicada, sin abrir el navegador. */
        @JavascriptInterface
        public void instalarActualizacion() {
            runOnUiThread(new Runnable() {
                @Override public void run() {
                    Actualizador.iniciar(MainActivity.this);
                }
            });
        }

        /** Para que la web sepa si hay un APK más nuevo que este. */
        @JavascriptInterface
        public int versionApp() {
            try {
                return getPackageManager().getPackageInfo(getPackageName(), 0).versionCode;
            } catch (PackageManager.NameNotFoundException e) {
                return 0;
            }
        }

        @JavascriptInterface
        public String leerClave() {
            return Sesion.clave(MainActivity.this);
        }

        @JavascriptInterface
        public void borrarSesion() {
            Sesion.borrar(MainActivity.this);
            Atajos.actualizar(MainActivity.this);
            Avisos.cancelar(MainActivity.this);
            Escucha.detener(MainActivity.this);
        }
    }

    // Sin esto, con la pantalla apagada Android puede cortar la conexión y atrasar los avisos.
    // Se pregunta una sola vez.
    private void pedirSinAhorroDeBateria() {
        PowerManager energia = (PowerManager) getSystemService(POWER_SERVICE);
        if (energia.isIgnoringBatteryOptimizations(getPackageName())
                || Sesion.prefs(this).getBoolean("bateriaPreguntada", false)) return;
        Sesion.prefs(this).edit().putBoolean("bateriaPreguntada", true).apply();
        try {
            startActivity(new Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException e) {
            // algunos teléfonos no tienen esa pantalla
        }
    }

    // Desde Android 13 hay que pedir permiso para mostrar notificaciones
    private void pedirPermisoDeAvisos() {
        String permiso = "android.permission.POST_NOTIFICATIONS";
        if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(permiso) != PackageManager.PERMISSION_GRANTED) {
            requestPermissions(new String[] { permiso }, 2);
        }
    }

    // Si la app ya estaba abierta, solo se trae al frente (sin recargar ni perder la sesión)
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String url = linkFrom(intent);
        if (!url.equals(HOME)) web.loadUrl(url);
    }

    @Override
    protected void onActivityResult(int request, int result, Intent data) {
        if (request == TOMAR_FOTO && !tomadas.isEmpty()) { despuesDeFoto(result); return; }
        if (request == GUARDAR && result == RESULT_OK && data != null) { guardarEn(data.getData()); return; }
        if (request != PICK_FILES || fileCallback == null) return;
        Uri[] files = null;
        if (result == RESULT_OK && data != null) {
            if (data.getClipData() != null) {
                files = new Uri[data.getClipData().getItemCount()];
                for (int i = 0; i < files.length; i++) files[i] = data.getClipData().getItemAt(i).getUri();
            } else if (data.getData() != null) {
                files = new Uri[] { data.getData() };
            }
        }
        fileCallback.onReceiveValue(files);
        fileCallback = null;
    }

    @Override
    protected void onSaveInstanceState(Bundle out) {
        super.onSaveInstanceState(out);
        web.saveState(out);
    }

    @Override
    public void onBackPressed() {
        if (videoGrande != null) cerrarVideo(); // "atrás" sale de la pantalla completa
        else if (web.canGoBack()) web.goBack();
        else super.onBackPressed();
    }

    private void cerrarVideo() {
        if (videoGrande == null) return;
        ((FrameLayout) getWindow().getDecorView()).removeView(videoGrande);
        videoGrande = null;
        getWindow().getDecorView().setSystemUiVisibility(View.SYSTEM_UI_FLAG_VISIBLE);
        alCerrarVideo.onCustomViewHidden();
        alCerrarVideo = null;
    }
}
