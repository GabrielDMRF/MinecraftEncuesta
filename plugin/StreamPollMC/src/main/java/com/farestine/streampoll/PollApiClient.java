package com.farestine.streampoll;

import com.google.gson.Gson;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.google.gson.annotations.SerializedName;
import java.net.URI;
import java.net.URISyntaxException;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.function.Consumer;
import org.bukkit.Bukkit;

final class PollApiClient {
  private final StreamPollPlugin plugin;
  private final HttpClient httpClient;
  private final Gson gson = new Gson();
  private String baseUrl;
  private String apiKey;

  PollApiClient(StreamPollPlugin plugin, String baseUrl, String apiKey) {
    this.plugin = plugin;
    this.httpClient = HttpClient.newBuilder()
        .connectTimeout(Duration.ofSeconds(5))
        .followRedirects(HttpClient.Redirect.NORMAL)
        .build();
    configure(baseUrl, apiKey);
  }

  void configure(String baseUrl, String apiKey) {
    this.baseUrl = baseUrl.replaceAll("/+$", "");
    this.apiKey = apiKey;
  }

  void startPoll(PollOption optionA, PollOption optionB, int durationSeconds, String targetPlayer,
                 Consumer<ApiPoll> success, Consumer<String> failure) {
    StartRequest requestBody = new StartRequest();
    requestBody.optionA = new WebOption(optionA);
    requestBody.optionB = new WebOption(optionB);
    requestBody.durationSeconds = durationSeconds;
    requestBody.targetPlayer = targetPlayer;
    request("/api/poll/start", "POST", gson.toJson(requestBody), PollEnvelope.class,
        response -> {
          if (response == null || response.poll == null || response.poll.id == null) {
            failure.accept("La API respondió sin datos de encuesta.");
          } else {
            success.accept(response.poll);
          }
        }, failure);
  }

  void getPollStatus(String pollId, Consumer<PollStatus> success, Consumer<String> failure) {
    request("/api/poll/status?pollId=" + pollId, "GET", null, PollStatus.class, success, failure);
  }

  void stopPoll(String pollId, Consumer<StopEnvelope> success, Consumer<String> failure) {
    StopRequest requestBody = new StopRequest();
    requestBody.pollId = pollId;
    request("/api/poll/stop", "POST", gson.toJson(requestBody), StopEnvelope.class, success, failure);
  }

  void resetDashboard(Runnable success, Consumer<String> failure) {
    request("/api/poll/reset", "POST", "{}", ResetEnvelope.class,
        response -> {
          if (response == null || !response.success) {
            failure.accept("La API no confirmó el reinicio del panel.");
          } else {
            success.run();
          }
        }, failure);
  }

  private <T> void request(String path, String method, String body, Class<T> responseType,
                           Consumer<T> success, Consumer<String> failure) {
    if (apiKey == null || apiKey.isBlank() || apiKey.equals("REEMPLAZA_CON_API_SECRET_KEY")) {
      failure.accept("Configura api.api-key en plugins/StreamPollMC/config.yml.");
      return;
    }

    URI uri;
    try {
      uri = new URI(baseUrl + path);
    } catch (URISyntaxException exception) {
      failure.accept("api.base-url no es una URL válida.");
      return;
    }
    if (!"https".equalsIgnoreCase(uri.getScheme()) && !"http".equalsIgnoreCase(uri.getScheme())) {
      failure.accept("api.base-url debe usar http o https.");
      return;
    }

    HttpRequest.Builder builder = HttpRequest.newBuilder()
        .uri(uri)
        .timeout(Duration.ofSeconds(12))
        .header("Authorization", "Bearer " + apiKey)
        .header("Accept", "application/json");
    if (body != null) {
      builder.header("Content-Type", "application/json")
          .POST(HttpRequest.BodyPublishers.ofString(body));
    } else {
      builder.GET();
    }

    HttpRequest request = builder.build();
    Bukkit.getScheduler().runTaskAsynchronously(plugin, () ->
        httpClient.sendAsync(request, HttpResponse.BodyHandlers.ofString())
            .whenComplete((response, throwable) -> {
              if (throwable != null) {
                failure.accept("No se pudo contactar la API: " + throwable.getMessage());
                return;
              }
              if (response.statusCode() < 200 || response.statusCode() >= 300) {
                failure.accept(readApiError(response));
                return;
              }
              try {
                success.accept(gson.fromJson(response.body(), responseType));
              } catch (RuntimeException exception) {
                failure.accept("La API devolvió una respuesta JSON inválida.");
              }
            })
    );
  }

  private String readApiError(HttpResponse<String> response) {
    try {
      JsonObject json = JsonParser.parseString(response.body()).getAsJsonObject();
      if (json.has("error")) {
        return "API (" + response.statusCode() + "): " + json.get("error").getAsString();
      }
    } catch (RuntimeException ignored) {
      // Fall back to the HTTP status when the server does not return JSON.
    }
    return "La API respondió HTTP " + response.statusCode() + ".";
  }

  static final class WebOption {
    final String title;
    final String description;
    final String difficulty;

    WebOption(PollOption option) {
      this.title = option.title();
      this.description = option.description();
      this.difficulty = option.difficulty();
    }
  }

  static final class StartRequest {
    WebOption optionA;
    WebOption optionB;
    int durationSeconds;
    String targetPlayer;
  }

  static final class StopRequest {
    String pollId;
  }

  static final class PollEnvelope {
    ApiPoll poll;
  }

  static final class StopEnvelope {
    ApiPoll poll;
  }

  static final class ResetEnvelope {
    boolean success;
  }

  static final class PollStatus {
    ApiPoll poll;
  }

  static final class ApiPoll {
    String id;
    String status;
    @SerializedName("ends_at")
    String endsAt;
    String winner;
    @SerializedName("tie_break")
    boolean tieBreak;
    @SerializedName("double_event")
    boolean doubleEvent;
    @SerializedName("votes_a")
    int votesA;
    @SerializedName("votes_b")
    int votesB;
  }
}
