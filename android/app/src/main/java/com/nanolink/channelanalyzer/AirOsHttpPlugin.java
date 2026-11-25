package com.nanolink.channelanalyzer;

import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import java.io.ByteArrayOutputStream;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.SecureRandom;
import java.security.cert.CertificateException;
import java.security.cert.X509Certificate;
import java.util.Iterator;
import java.util.Locale;
import javax.net.ssl.HostnameVerifier;
import javax.net.ssl.HttpsURLConnection;
import javax.net.ssl.SSLContext;
import javax.net.ssl.SSLSession;
import javax.net.ssl.TrustManager;
import javax.net.ssl.X509TrustManager;

@CapacitorPlugin(name = "AirOsHttp")
public class AirOsHttpPlugin extends Plugin {
    private static final int CONNECT_TIMEOUT_MS = 7000;
    private static final int READ_TIMEOUT_MS = 10000;

    @PluginMethod
    public void probeCertificate(PluginCall call) {
        String urlText = call.getString("url", "");
        HttpsURLConnection connection = null;
        try {
            URL url = new URL(urlText);
            requirePrivateLanHttps(url);
            connection = (HttpsURLConnection) url.openConnection();
            connection.setUseCaches(false);
            connection.setDefaultUseCaches(false);
            connection.setSSLSocketFactory(createTrustManager(null).getSocketFactory());
            connection.setHostnameVerifier(new HostnameVerifier() {
                @Override public boolean verify(String hostname, SSLSession session) { return true; }
            });
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod("GET");
            connection.setRequestProperty("Accept", "text/html,application/json;q=0.9,*/*;q=0.8");
            connection.getResponseCode(); // Complete TLS handshake; this request contains no credentials.
            java.security.cert.Certificate[] chain = connection.getServerCertificates();
            if (chain.length == 0 || !(chain[0] instanceof X509Certificate)) throw new CertificateException("The device did not present an X.509 certificate.");
            X509Certificate leaf = (X509Certificate) chain[0];
            JSObject result = new JSObject();
            result.put("sha256", sha256Fingerprint(leaf));
            result.put("subject", leaf.getSubjectX500Principal().getName());
            result.put("issuer", leaf.getIssuerX500Principal().getName());
            result.put("validUntil", leaf.getNotAfter().toString());
            call.resolve(result);
        } catch (Exception error) {
            call.reject(safeMessage(error), error);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    @PluginMethod
    public void request(PluginCall call) {
        String urlText = call.getString("url", "");
        String method = call.getString("method", "GET").toUpperCase(Locale.ROOT);
        String tlsPin = call.getString("tlsPin", "");
        HttpURLConnection connection = null;
        try {
            URL url = new URL(urlText);
            requirePrivateLan(url);
            if (!(method.equals("GET") || method.equals("POST"))) throw new IllegalArgumentException("Only GET and POST requests are permitted.");
            if ("https".equalsIgnoreCase(url.getProtocol())) {
                if (tlsPin.isEmpty()) throw new CertificateException("The HTTPS certificate has not been approved for this session.");
                HttpsURLConnection https = (HttpsURLConnection) url.openConnection();
                https.setSSLSocketFactory(createTrustManager(tlsPin).getSocketFactory());
                https.setHostnameVerifier(new HostnameVerifier() {
                    @Override public boolean verify(String hostname, SSLSession session) { return true; }
                });
                connection = https;
            } else if ("http".equalsIgnoreCase(url.getProtocol())) {
                connection = (HttpURLConnection) url.openConnection();
            } else {
                throw new IllegalArgumentException("Only HTTP and HTTPS are supported.");
            }
            connection.setConnectTimeout(CONNECT_TIMEOUT_MS);
            connection.setReadTimeout(READ_TIMEOUT_MS);
            connection.setUseCaches(false);
            connection.setDefaultUseCaches(false);
            connection.setInstanceFollowRedirects(false);
            connection.setRequestMethod(method);
            JSObject headers = call.getObject("headers", new JSObject());
            Iterator<String> keys = headers.keys();
            while (keys.hasNext()) {
                String key = keys.next();
                String value = headers.optString(key, "");
                if (!key.equalsIgnoreCase("host") && !key.equalsIgnoreCase("content-length")) connection.setRequestProperty(key, value);
            }
            String data = call.getString("data", null);
            if ("POST".equals(method) && data != null) {
                connection.setDoOutput(true);
                byte[] bytes = data.getBytes(StandardCharsets.UTF_8);
                try (java.io.OutputStream output = connection.getOutputStream()) {
                    output.write(bytes);
                }
            }
            int status = connection.getResponseCode();
            JSObject response = new JSObject();
            response.put("status", status);
            response.put("headers", responseHeaders(connection));
            response.put("data", responseBody(connection));
            call.resolve(response);
        } catch (Exception error) {
            call.reject(safeMessage(error), error);
        } finally {
            if (connection != null) connection.disconnect();
        }
    }

    private static void requirePrivateLanHttps(URL url) throws Exception {
        if (!"https".equalsIgnoreCase(url.getProtocol())) throw new IllegalArgumentException("Certificate inspection requires HTTPS.");
        requirePrivateLan(url);
    }

    private static void requirePrivateLan(URL url) throws Exception {
        if (!"http".equalsIgnoreCase(url.getProtocol()) && !"https".equalsIgnoreCase(url.getProtocol())) throw new IllegalArgumentException("Unsupported protocol.");
        String host = url.getHost();
        if (host == null || !host.matches("[0-9]{1,3}(\\.[0-9]{1,3}){3}")) throw new IllegalArgumentException("Enter a private IPv4 address.");
        String[] octets = host.split("\\.");
        int a = Integer.parseInt(octets[0]);
        int b = Integer.parseInt(octets[1]);
        int c = Integer.parseInt(octets[2]);
        int d = Integer.parseInt(octets[3]);
        if (a > 255 || b > 255 || c > 255 || d > 255) throw new IllegalArgumentException("Invalid IPv4 address.");
        boolean privateAddress = a == 10 || (a == 192 && b == 168) || (a == 172 && b >= 16 && b <= 31) || (a == 169 && b == 254);
        if (!privateAddress) throw new IllegalArgumentException("Only private LAN addresses are allowed.");
    }

    private static SSLContext createTrustManager(final String expectedFingerprint) throws Exception {
        X509TrustManager trustManager = new X509TrustManager() {
            @Override public void checkClientTrusted(X509Certificate[] chain, String authType) {}
            @Override public void checkServerTrusted(X509Certificate[] chain, String authType) throws CertificateException {
                if (chain == null || chain.length == 0) throw new CertificateException("No device certificate was presented.");
                try {
                    // For user-approved self-signed airOS certificates, trust is based on explicit
                    // consent and an exact leaf-certificate pin rather than public CA validity dates.
                    if (expectedFingerprint != null && !expectedFingerprint.equalsIgnoreCase(sha256Fingerprint(chain[0]))) {
                        throw new CertificateException("The device certificate changed after approval. Review it again before logging in.");
                    }
                } catch (CertificateException error) {
                    throw error;
                } catch (Exception error) {
                    throw new CertificateException("Could not verify the device certificate.", error);
                }
            }
            @Override public X509Certificate[] getAcceptedIssuers() { return new X509Certificate[0]; }
        };
        SSLContext context = SSLContext.getInstance("TLS");
        context.init(null, new TrustManager[] { trustManager }, new SecureRandom());
        return context;
    }

    private static String sha256Fingerprint(X509Certificate certificate) throws Exception {
        byte[] digest = MessageDigest.getInstance("SHA-256").digest(certificate.getEncoded());
        StringBuilder output = new StringBuilder();
        for (byte value : digest) output.append(String.format(Locale.ROOT, "%02X", value & 0xff));
        return output.toString();
    }

    private static JSObject responseHeaders(HttpURLConnection connection) {
        JSObject result = new JSObject();
        for (int index = 1; ; index++) {
            String key = connection.getHeaderFieldKey(index);
            String value = connection.getHeaderField(index);
            if (key == null && value == null) break;
            if (key != null && value != null) {
                String existing = result.optString(key, "");
                result.put(key, existing.isEmpty() ? value : existing + ", " + value);
            }
        }
        return result;
    }

    private static String responseBody(HttpURLConnection connection) throws Exception {
        InputStream stream = connection.getResponseCode() >= 400 ? connection.getErrorStream() : connection.getInputStream();
        if (stream == null) return "";
        ByteArrayOutputStream output = new ByteArrayOutputStream();
        byte[] buffer = new byte[4096];
        int read;
        while ((read = stream.read(buffer)) != -1) output.write(buffer, 0, read);
        stream.close();
        return output.toString("UTF-8");
    }

    private static String safeMessage(Exception error) {
        String message = error.getMessage();
        return message == null || message.isEmpty() ? error.getClass().getSimpleName() : error.getClass().getSimpleName() + ": " + message;
    }
}
