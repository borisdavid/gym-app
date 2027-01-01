package io.github.borisdavid.encoreune;

import android.Manifest;
import android.app.Activity;
import android.content.Intent;
import android.net.Uri;
import android.os.CancellationSignal;
import android.view.WindowManager;
import androidx.activity.result.ActivityResult;
import androidx.core.content.ContextCompat;
import androidx.credentials.ClearCredentialStateRequest;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.ClearCredentialException;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.ActivityCallback;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;

/** Ce que le site ne peut pas faire seul : repos sur l'écran verrouillé, écran allumé, compte Google, mise à jour. */
@CapacitorPlugin(
    name = "Companion",
    permissions = @Permission(alias = "notifications", strings = { Manifest.permission.POST_NOTIFICATIONS })
)
public class CompanionPlugin extends Plugin {

    @PluginMethod
    public void askNotifications(PluginCall call) {
        // Avant Android 13, les notifications sont permises d'office.
        if (android.os.Build.VERSION.SDK_INT < 33 || getPermissionState("notifications") == PermissionState.GRANTED) call.resolve();
        else requestPermissionForAlias("notifications", call, "asked");
    }

    @PermissionCallback
    private void asked(PluginCall call) {
        call.resolve();
    }

    @PluginMethod
    public void rest(PluginCall call) {
        Long end = call.getLong("end");
        if (end == null) {
            call.reject("end manquant");
            return;
        }
        Rest.start(getContext(), end, call.getString("title", ""), call.getString("text", ""));
        call.resolve();
    }

    @PluginMethod
    public void stopRest(PluginCall call) {
        Rest.stop(getContext());
        call.resolve();
    }

    @PluginMethod
    public void awake(PluginCall call) {
        boolean on = Boolean.TRUE.equals(call.getBoolean("on", false));
        getActivity().runOnUiThread(() -> {
            if (on) getActivity().getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            else getActivity().getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            call.resolve();
        });
    }

    @PluginMethod
    public void signIn(PluginCall call) {
        String clientId = call.getString("clientId");
        if (clientId == null) {
            call.reject("clientId manquant");
            return;
        }
        GetCredentialRequest request = new GetCredentialRequest.Builder()
            .addCredentialOption(new GetSignInWithGoogleOption.Builder(clientId).build())
            .build();
        CredentialManager.create(getContext()).getCredentialAsync(
            getActivity(),
            request,
            new CancellationSignal(),
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<GetCredentialResponse, GetCredentialException>() {
                @Override
                public void onResult(GetCredentialResponse response) {
                    Credential c = response.getCredential();
                    if (!(c instanceof CustomCredential) || !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(c.getType())) {
                        call.reject("Réponse inattendue", "unexpected");
                        return;
                    }
                    JSObject out = new JSObject();
                    out.put("idToken", GoogleIdTokenCredential.createFrom(c.getData()).getIdToken());
                    call.resolve(out);
                }

                @Override
                public void onError(GetCredentialException e) {
                    call.reject(e.getType(), e instanceof GetCredentialCancellationException ? "cancelled" : "google");
                }
            }
        );
    }

    @PluginMethod
    public void signOut(PluginCall call) {
        CredentialManager.create(getContext()).clearCredentialStateAsync(
            new ClearCredentialStateRequest(),
            null,
            ContextCompat.getMainExecutor(getContext()),
            new CredentialManagerCallback<Void, ClearCredentialException>() {
                @Override
                public void onResult(Void v) {
                    call.resolve();
                }

                @Override
                public void onError(ClearCredentialException e) {
                    call.resolve();
                }
            }
        );
    }

    // Hors du fil des plugins : un repos peut démarrer pendant le téléchargement.
    @PluginMethod
    public void updateWeb(PluginCall call) {
        new Thread(() -> {
            try {
                String dir = Update.web(getContext(), call.getString("url"), call.getString("id"));
                call.resolve();
                getBridge().setServerBasePath(dir); // recharge la page
            } catch (IOException | RuntimeException e) {
                call.reject(String.valueOf(e.getMessage()), "update");
            }
        }).start();
    }

    @PluginMethod
    public void updateApk(PluginCall call) {
        new Thread(() -> {
            try {
                getContext().startActivity(Update.apk(getContext(), call.getString("url")));
                call.resolve();
            } catch (IOException | RuntimeException e) {
                call.reject(String.valueOf(e.getMessage()), "update");
            }
        }).start();
    }

    @PluginMethod
    public void ready(PluginCall call) {
        Update.ready(getContext());
        call.resolve();
    }

    @PluginMethod
    public void save(PluginCall call) {
        Intent i = new Intent(Intent.ACTION_CREATE_DOCUMENT)
            .addCategory(Intent.CATEGORY_OPENABLE)
            .setType("application/json")
            .putExtra(Intent.EXTRA_TITLE, call.getString("name", "encore-une.json"));
        startActivityForResult(call, i, "saved");
    }

    @ActivityCallback
    private void saved(PluginCall call, ActivityResult result) {
        if (call == null) return;
        Uri uri = result.getResultCode() == Activity.RESULT_OK && result.getData() != null ? result.getData().getData() : null;
        if (uri == null) {
            call.reject("Annulé", "cancelled");
            return;
        }
        try (OutputStream out = getContext().getContentResolver().openOutputStream(uri, "wt")) {
            out.write(call.getString("text", "").getBytes(StandardCharsets.UTF_8));
            call.resolve();
        } catch (Exception e) {
            call.reject("Écriture impossible", "write");
        }
    }
}
