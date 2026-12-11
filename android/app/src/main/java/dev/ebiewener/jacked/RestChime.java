package dev.ebiewener.jacked;

import android.content.BroadcastReceiver.PendingResult;
import android.content.Context;
import android.content.res.AssetFileDescriptor;
import android.media.AudioAttributes;
import android.media.MediaPlayer;
import android.os.Handler;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.util.Log;
import java.io.IOException;

final class RestChime {
    private static final AudioAttributes AUDIO = new AudioAttributes.Builder()
        .setUsage(AudioAttributes.USAGE_ALARM)
        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
        .build();

    static void play(Context context, PendingResult broadcast) {
        MediaPlayer player = new MediaPlayer();
        Handler handler = new Handler(Looper.getMainLooper());
        Runnable finish = new Runnable() {
            private boolean finished;

            @Override
            public void run() {
                if (finished) return;
                finished = true;
                handler.removeCallbacks(this);
                player.release();
                if (broadcast != null) broadcast.finish();
            }
        };
        try (AssetFileDescriptor sound = context.getResources().openRawResourceFd(R.raw.rest_chime)) {
            player.setAudioAttributes(AUDIO);
            player.setWakeMode(context, PowerManager.PARTIAL_WAKE_LOCK);
            player.setDataSource(sound);
            player.setOnCompletionListener(ignored -> finish.run());
            player.setOnErrorListener((ignored, what, extra) -> {
                finish.run();
                return true;
            });
            player.prepare();
            // Bound the receiver lifetime even if the audio device never reports completion.
            handler.postDelayed(finish, 3000);
            player.start();
        } catch (IOException | RuntimeException error) {
            Log.w("RestChime", "Could not play the rest chime", error);
            finish.run();
        }
        context.getSystemService(Vibrator.class).vibrate(
            VibrationEffect.createWaveform(new long[]{0, 120, 80, 120}, -1), AUDIO);
    }
}
