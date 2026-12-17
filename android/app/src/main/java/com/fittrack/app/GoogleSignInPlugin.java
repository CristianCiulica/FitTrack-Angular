package com.fittrack.app;

import android.os.CancellationSignal;
import android.view.View;
import android.view.ViewTreeObserver;
import androidx.core.content.ContextCompat;
import androidx.credentials.Credential;
import androidx.credentials.CredentialManager;
import androidx.credentials.CredentialManagerCallback;
import androidx.credentials.CustomCredential;
import androidx.credentials.GetCredentialRequest;
import androidx.credentials.GetCredentialResponse;
import androidx.credentials.exceptions.GetCredentialCancellationException;
import androidx.credentials.exceptions.GetCredentialException;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption;
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential;

@CapacitorPlugin(name = "FitTrackGoogle")
public class GoogleSignInPlugin extends Plugin {
    @PluginMethod
    public void signIn(PluginCall call) {
        getActivity().runOnUiThread(() -> new SignInAttempt(call).start());
    }

    private final class SignInAttempt implements
        CredentialManagerCallback<GetCredentialResponse, GetCredentialException>,
        ViewTreeObserver.OnWindowFocusChangeListener {

        private final PluginCall call;
        private final View window = getActivity().getWindow().getDecorView();
        private final CancellationSignal cancellation = new CancellationSignal();
        private final Runnable recoverAfterReturn = () -> {
            if (window.hasWindowFocus() && finish()) {
                cancellation.cancel();
                rejectCancellation();
            }
        };
        private boolean leftWindow;
        private boolean finished;

        SignInAttempt(PluginCall call) {
            this.call = call;
        }

        void start() {
            window.getViewTreeObserver().addOnWindowFocusChangeListener(this);
            try {
                GetSignInWithGoogleOption option = new GetSignInWithGoogleOption.Builder(
                    getContext().getString(R.string.default_web_client_id)
                ).build();
                GetCredentialRequest request = new GetCredentialRequest.Builder()
                    .addCredentialOption(option).build();
                CredentialManager.create(getActivity()).getCredentialAsync(
                    getActivity(), request, cancellation, ContextCompat.getMainExecutor(getActivity()), this
                );
            } catch (RuntimeException error) {
                if (finish()) call.reject("Google sign-in failed.", error);
            }
        }

        @Override
        public void onWindowFocusChanged(boolean hasFocus) {
            window.removeCallbacks(recoverAfterReturn);
            if (!hasFocus) {
                leftWindow = true;
            } else if (leftWindow) {
                // Let Credential Manager deliver its result before recovering a missing callback.
                window.postDelayed(recoverAfterReturn, 10_000);
            }
        }

        @Override
        public void onResult(GetCredentialResponse response) {
            if (!finish()) return;
            Credential credential = response.getCredential();
            if (!(credential instanceof CustomCredential) ||
                !GoogleIdTokenCredential.TYPE_GOOGLE_ID_TOKEN_CREDENTIAL.equals(credential.getType())) {
                call.reject("Unexpected Google credential type.");
                return;
            }
            try {
                String token = GoogleIdTokenCredential.createFrom(credential.getData()).getIdToken();
                JSObject result = new JSObject();
                result.put("idToken", token);
                call.resolve(result);
            } catch (Exception error) {
                call.reject("Invalid Google credential.", error);
            }
        }

        @Override
        public void onError(GetCredentialException error) {
            if (!finish()) return;
            if (error instanceof GetCredentialCancellationException) {
                rejectCancellation();
            } else {
                call.reject("Google sign-in failed.", error);
            }
        }

        private boolean finish() {
            if (finished) return false;
            finished = true;
            window.removeCallbacks(recoverAfterReturn);
            window.getViewTreeObserver().removeOnWindowFocusChangeListener(this);
            return true;
        }

        private void rejectCancellation() {
            call.reject("Sign-in cancelled.", "auth/cancelled-popup-request");
        }
    }
}
