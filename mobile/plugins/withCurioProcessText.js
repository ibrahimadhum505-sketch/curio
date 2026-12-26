const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withStringsXml,
  withDangerousMod,
} = require('@expo/config-plugins');

const DEFAULT_SUPABASE_URL = 'https://cncielddmovetqpvnizb.supabase.co';
const DEFAULT_SUPABASE_ANON_KEY = 'sb_publishable_rZVSOnAQt0HervXNLyrnCQ_nFMlcwZG';

function getProcessTextActivityKotlin(packageName) {
  return `package ${packageName}

import android.app.Activity
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.widget.Toast
import org.json.JSONObject
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.concurrent.Executors

/**
 * Headless Activity registered for Android's native ACTION_PROCESS_TEXT toolbar menu.
 * Appears as "Save to Note" next to Copy / Share when text is highlighted in any app.
 *
 * Uses Theme.NoDisplay so the user never leaves their current reading screen.
 * Calls finish() immediately in onCreate() to comply with Android's Theme.NoDisplay contract,
 * while completing the HTTPS POST on a background executor and posting a Toast via mainLooper.
 */
class ProcessTextActivity : Activity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val selectedText = intent
            ?.getCharSequenceExtra(Intent.EXTRA_PROCESS_TEXT)
            ?.toString()
            ?.trim()
            .orEmpty()

        val appContext = applicationContext

        if (selectedText.isEmpty()) {
            showToast(appContext, "No text selected")
            finish()
            return
        }

        val supabaseUrl = getString(R.string.curio_supabase_url).trimEnd('/')
        val supabaseKey = getString(R.string.curio_supabase_anon_key).trim()

        if (supabaseUrl.isEmpty() || supabaseKey.isEmpty()) {
            showToast(appContext, "Supabase is not configured")
            finish()
            return
        }

        val callingPackage = referrer?.host ?: callingActivity?.packageName

        executor.execute {
            val saved = postNote(
                supabaseUrl = supabaseUrl,
                supabaseKey = supabaseKey,
                selectedText = selectedText,
                sourceTitle = callingPackage
            )
            showToast(appContext, if (saved) "Saved to Note" else "Failed to save")
        }

        // Must finish immediately for Theme.NoDisplay activities on Android 6.0+
        finish()
    }

    private fun postNote(
        supabaseUrl: String,
        supabaseKey: String,
        selectedText: String,
        sourceTitle: String?
    ): Boolean {
        var connection: HttpURLConnection? = null
        return try {
            val endpoint = URL("$supabaseUrl/rest/v1/notes")
            connection = (endpoint.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10_000
                readTimeout = 10_000
                doOutput = true
                setRequestProperty("apikey", supabaseKey)
                setRequestProperty("Authorization", "Bearer $supabaseKey")
                setRequestProperty("Content-Type", "application/json")
                setRequestProperty("Prefer", "return=minimal")
            }

            val payload = JSONObject().apply {
                put("selected_text", selectedText)
                put("platform", "android")
                if (!sourceTitle.isNullOrBlank()) {
                    put("source_title", sourceTitle)
                }
            }

            OutputStreamWriter(connection.outputStream, Charsets.UTF_8).use { writer ->
                writer.write(payload.toString())
                writer.flush()
            }

            val code = connection.responseCode
            code in 200..299
        } catch (_: Exception) {
            false
        } finally {
            connection?.disconnect()
        }
    }

    private fun showToast(appContext: android.content.Context, message: String) {
        Handler(Looper.getMainLooper()).post {
            Toast.makeText(appContext, message, Toast.LENGTH_SHORT).show()
        }
    }

    companion object {
        private val executor = Executors.newSingleThreadExecutor()
    }
}
`;
}

function setStringResource(stringsXml, name, value) {
  const resources = stringsXml.resources;
  if (!resources.string) {
    resources.string = [];
  }
  const existing = resources.string.find((item) => item.$.name === name);
  if (existing) {
    existing._ = value;
  } else {
    resources.string.push({
      $: { name, translatable: 'false' },
      _: value,
    });
  }
}

module.exports = function withCurioProcessText(config) {
  const supabaseUrl = process.env.EXPO_PUBLIC_SUPABASE_URL || DEFAULT_SUPABASE_URL;
  const supabaseAnonKey =
    process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY || DEFAULT_SUPABASE_ANON_KEY;

  // 1. Inject Supabase credentials into android/app/src/main/res/values/strings.xml
  config = withStringsXml(config, (modConfig) => {
    setStringResource(modConfig.modResults, 'curio_supabase_url', supabaseUrl);
    setStringResource(modConfig.modResults, 'curio_supabase_anon_key', supabaseAnonKey);
    return modConfig;
  });

  // 2. Register .ProcessTextActivity in AndroidManifest.xml
  config = withAndroidManifest(config, (modConfig) => {
    const manifest = modConfig.modResults;
    const application = manifest.manifest.application?.[0];
    if (!application) return modConfig;

    if (!application.activity) {
      application.activity = [];
    }

    const activityName = '.ProcessTextActivity';
    const alreadyExists = application.activity.some(
      (act) => act.$['android:name'] === activityName
    );

    if (!alreadyExists) {
      application.activity.push({
        $: {
          'android:name': activityName,
          'android:label': 'Save to Note',
          'android:theme': '@android:style/Theme.NoDisplay',
          'android:exported': 'true',
          'android:excludeFromRecents': 'true',
          'android:noHistory': 'true',
        },
        'intent-filter': [
          {
            action: [
              {
                $: { 'android:name': 'android.intent.action.PROCESS_TEXT' },
              },
            ],
            category: [
              {
                $: { 'android:name': 'android.intent.category.DEFAULT' },
              },
            ],
            data: [
              {
                $: { 'android:mimeType': 'text/plain' },
              },
            ],
          },
        ],
      });
    }

    return modConfig;
  });

  // 3. Write ProcessTextActivity.kt into the generated Android package directory
  config = withDangerousMod(config, [
    'android',
    (modConfig) => {
      const packageName =
        modConfig.android?.package || config.android?.package || 'com.curio.notes';
      const packagePath = packageName.replace(/\./g, path.sep);
      const targetDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'java',
        packagePath
      );
      fs.mkdirSync(targetDir, { recursive: true });
      fs.writeFileSync(
        path.join(targetDir, 'ProcessTextActivity.kt'),
        getProcessTextActivityKotlin(packageName),
        'utf8'
      );
      return modConfig;
    },
  ]);

  return config;
};
