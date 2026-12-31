package org.openwaqf.maktuba;

import android.os.Build;
import android.security.keystore.KeyGenParameterSpec;
import android.security.keystore.KeyProperties;
import androidx.biometric.BiometricManager.Authenticators;
import androidx.biometric.BiometricPrompt;
import java.io.IOException;
import java.security.GeneralSecurityException;
import java.security.KeyStore;
import javax.crypto.Cipher;
import javax.crypto.KeyGenerator;
import javax.crypto.SecretKey;
import javax.crypto.spec.GCMParameterSpec;

/**
 * The owner's key is kept on the phone encrypted by a second key, which never leaves the phone's
 * secure hardware and works only after the fingerprint or the screen lock.
 *
 * Android 11 and newer: each use of that key needs its own fingerprint or screen lock.
 * Android 8 to 10 cannot tie one use to the PIN, so the key works for a few seconds after the owner
 * passed the prompt.
 *
 * Removing the screen lock destroys that key for good. Then only the printed key opens the record.
 */
final class KeyVault {

    private static final String STORE = "AndroidKeyStore";
    private static final String ALIAS = "maktuba_record_key";
    private static final String CIPHER = "AES/GCM/NoPadding";
    static final int OPEN_SECONDS = 15;

    /** How a prompt that did not pass ended. */
    static final String CANCELLED = "cancelled";
    static final String LOST = "lost";
    /** The phone could not do it, for a reason that is not the owner's. */
    static final String FAILED = "failed";

    private KeyVault() {}

    /** Whether each use of the key can ask for the fingerprint or the screen lock by itself. */
    static boolean perUse(int sdk) {
        return sdk >= Build.VERSION_CODES.R;
    }

    /** What the prompt accepts. Before Android 11, the PIN only goes together with any fingerprint. */
    static int accepted(int sdk) {
        return (perUse(sdk) ? Authenticators.BIOMETRIC_STRONG : Authenticators.BIOMETRIC_WEAK) |
        Authenticators.DEVICE_CREDENTIAL;
    }

    /** No screen lock on the phone any more means the key is gone. Anything else: the owner can try again. */
    static String ended(int promptError) {
        return promptError == BiometricPrompt.ERROR_NO_DEVICE_CREDENTIAL ? LOST : CANCELLED;
    }

    /** A new key in the secure hardware, in place of any older one. */
    static SecretKey make() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        // A key that died with a removed screen lock cannot always be deleted (seen on Android 10).
        // The new key takes its place anyway.
        try {
            if (store.containsAlias(ALIAS)) store.deleteEntry(ALIAS);
        } catch (GeneralSecurityException | RuntimeException e) {
            // Nothing to do: see above.
        }
        KeyGenParameterSpec.Builder spec = new KeyGenParameterSpec.Builder(
            ALIAS,
            KeyProperties.PURPOSE_ENCRYPT | KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .setUserAuthenticationRequired(true)
            // A new fingerprint must not destroy the key: the printed key is the last resort, not the first.
            .setInvalidatedByBiometricEnrollment(false);
        if (perUse(Build.VERSION.SDK_INT)) {
            spec.setUserAuthenticationParameters(
                0,
                KeyProperties.AUTH_BIOMETRIC_STRONG | KeyProperties.AUTH_DEVICE_CREDENTIAL
            );
        } else {
            spec.setUserAuthenticationValidityDurationSeconds(OPEN_SECONDS);
        }
        KeyGenerator maker = KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, STORE);
        maker.init(spec.build());
        return maker.generateKey();
    }

    /** The key made before, or null when the phone no longer has it. */
    static SecretKey find() throws GeneralSecurityException, IOException {
        KeyStore store = KeyStore.getInstance(STORE);
        store.load(null);
        return (SecretKey) store.getKey(ALIAS, null);
    }

    static Cipher toLock(SecretKey key) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.ENCRYPT_MODE, key);
        return cipher;
    }

    static Cipher toOpen(SecretKey key, byte[] iv) throws GeneralSecurityException {
        Cipher cipher = Cipher.getInstance(CIPHER);
        cipher.init(Cipher.DECRYPT_MODE, key, new GCMParameterSpec(128, iv));
        return cipher;
    }
}
