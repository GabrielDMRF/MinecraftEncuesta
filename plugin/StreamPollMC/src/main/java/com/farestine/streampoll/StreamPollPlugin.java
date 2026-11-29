package com.farestine.streampoll;

import java.net.URI;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.bukkit.command.CommandSender;
import org.bukkit.command.PluginCommand;
import org.bukkit.configuration.ConfigurationSection;
import org.bukkit.plugin.java.JavaPlugin;

public final class StreamPollPlugin extends JavaPlugin {
  private static final String CHAT_PREFIX =
      "<gradient:#8b5cf6:#e879f9><bold>STREAM POLL</bold></gradient> <dark_gray>»</dark_gray> ";
  private static final String LEGACY_CHAT_PREFIX =
      "<gradient:#7dd3fc:#a7f3d0><bold>STREAM POLL</bold></gradient> <dark_gray>»</dark_gray> ";
  private final MiniMessage miniMessage = MiniMessage.miniMessage();
  private List<PollOption> options = List.of();
  private String apiBaseUrl;
  private String websiteUrl;
  private String apiKey;
  private int durationSeconds;
  private int statusPollIntervalSeconds;
  private int autoPollIntervalMinutes;
  private int dropPickupDelaySeconds;
  private boolean autoPollEnabledOnStartup;
  private PollApiClient apiClient;
  private PollManager pollManager;

  @Override
  public void onEnable() {
    saveDefaultConfig();
    getConfig().options().copyDefaults(true);
    if (LEGACY_CHAT_PREFIX.equals(getConfig().getString("messages.prefix"))) {
      getConfig().set("messages.prefix", CHAT_PREFIX);
    }
    saveConfig();
    reloadSettings();
    apiClient = new PollApiClient(this, apiBaseUrl, apiKey);
    pollManager = new PollManager(this, apiClient);
    getServer().getPluginManager().registerEvents(pollManager, this);

    StartCommand startCommand = new StartCommand(this);
    registerCommand("start", startCommand);
    registerCommand("streampoll", new StreamPollCommand(this));
    if (autoPollEnabledOnStartup) {
      pollManager.startAutoPoll(getServer().getConsoleSender(), false);
    }
    getLogger().info("StreamPollMC habilitado con " + options.size() + " opciones.");
  }

  @Override
  public void onDisable() {
    if (pollManager != null) {
      pollManager.shutdown();
    }
  }

  private void registerCommand(String name, org.bukkit.command.TabExecutor executor) {
    PluginCommand command = getCommand(name);
    if (command == null) {
      getLogger().severe("El comando '" + name + "' no está declarado en plugin.yml.");
      return;
    }
    command.setExecutor(executor);
    command.setTabCompleter(executor);
  }

  public void reloadSettings() {
    reloadConfig();
    apiBaseUrl = stripTrailingSlash(getConfig().getString("api.base-url", ""));
    websiteUrl = getConfig().getString("api.website-url", "");
    apiKey = getConfig().getString("api.api-key", "");
    durationSeconds = getConfig().getInt("poll.duration-seconds", 45);
    statusPollIntervalSeconds = getConfig().getInt("poll.status-poll-interval-seconds", 2);
    autoPollIntervalMinutes = getConfig().getInt("auto-poll.interval-minutes", 2);
    autoPollEnabledOnStartup = getConfig().getBoolean("auto-poll.enabled-on-startup", false);
    dropPickupDelaySeconds = getConfig().getInt("effects.drop-pickup-delay-seconds", 5);

    if (durationSeconds < 5 || durationSeconds > 3600) {
      durationSeconds = 45;
      getLogger().warning("poll.duration-seconds debe estar entre 5 y 3600; se usará 45.");
    }
    if (statusPollIntervalSeconds < 1 || statusPollIntervalSeconds > 30) {
      statusPollIntervalSeconds = 2;
      getLogger().warning("poll.status-poll-interval-seconds debe estar entre 1 y 30; se usará 2.");
    }
    if (autoPollIntervalMinutes < 1 || autoPollIntervalMinutes > 1440) {
      autoPollIntervalMinutes = 2;
      getLogger().warning("auto-poll.interval-minutes debe estar entre 1 y 1440; se usará 2.");
    }
    if (dropPickupDelaySeconds < 0 || dropPickupDelaySeconds > 60) {
      dropPickupDelaySeconds = 5;
      getLogger().warning("effects.drop-pickup-delay-seconds debe estar entre 0 y 60; se usará 5.");
    }
    if (!isHttpUrl(apiBaseUrl) || !isHttpUrl(websiteUrl)) {
      getLogger().warning("api.base-url y api.website-url deben ser URLs http(s) válidas.");
    }

    ConfigurationSection section = getConfig().getConfigurationSection("options");
    List<PollOption> loaded = new ArrayList<>();
    if (section != null) {
      for (String id : section.getKeys(false)) {
        ConfigurationSection optionSection = section.getConfigurationSection(id);
        if (optionSection == null) {
          getLogger().warning("Se omite la opción '" + id + "': configuración inválida.");
          continue;
        }
        try {
          PollOption option = PollOption.fromConfig(id.toLowerCase(Locale.ROOT), optionSection);
          if (option.title().isBlank() || option.description().isBlank() || option.commands().isEmpty()) {
            getLogger().warning("Se omite la opción '" + id + "': completa title, description y commands.");
            continue;
          }
          loaded.add(option);
        } catch (IllegalArgumentException exception) {
          getLogger().warning("Se omite la opción '" + id + "': category/outcome no reconocidos.");
        }
      }
    }
    options = Collections.unmodifiableList(loaded);
    if (options.size() < 2) {
      getLogger().warning("Configura al menos dos opciones válidas para poder iniciar encuestas.");
    }
    if (apiClient != null) {
      apiClient.configure(apiBaseUrl, apiKey);
    }
  }

  private boolean isHttpUrl(String value) {
    try {
      String scheme = URI.create(value).getScheme();
      return scheme != null && (scheme.equalsIgnoreCase("http") || scheme.equalsIgnoreCase("https"));
    } catch (IllegalArgumentException exception) {
      return false;
    }
  }

  private String stripTrailingSlash(String value) {
    return value == null ? "" : value.replaceAll("/+$", "");
  }

  public List<PollOption> getOptions() {
    return options;
  }

  public int getDurationSeconds() {
    return durationSeconds;
  }

  public int getStatusPollIntervalSeconds() {
    return statusPollIntervalSeconds;
  }

  public int getAutoPollIntervalMinutes() {
    return autoPollIntervalMinutes;
  }

  public int getDropPickupDelaySeconds() {
    return dropPickupDelaySeconds;
  }

  public String getWebsiteUrl() {
    return websiteUrl;
  }

  public PollApiClient getApiClient() {
    return apiClient;
  }

  public PollManager getPollManager() {
    return pollManager;
  }

  public void sendMessage(CommandSender recipient, String message) {
    sendMessage(recipient, message, NamedTextColor.GRAY);
  }

  public void sendMessage(CommandSender recipient, String message, NamedTextColor color) {
    recipient.sendMessage(prefixMessage(Component.text(message, color)));
  }

  public Component prefixMessage(Component message) {
    String prefix = getConfig().getString(
        "messages.prefix",
        CHAT_PREFIX
    );
    return Component.text()
        .append(miniMessage.deserialize(prefix))
        .append(message)
        .decoration(TextDecoration.ITALIC, false)
        .build();
  }
}
