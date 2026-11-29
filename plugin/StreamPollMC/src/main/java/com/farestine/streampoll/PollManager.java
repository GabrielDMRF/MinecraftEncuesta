package com.farestine.streampoll;

import java.time.Duration;
import java.time.Instant;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.regex.Matcher;
import java.util.regex.Pattern;
import net.kyori.adventure.text.Component;
import net.kyori.adventure.text.event.ClickEvent;
import net.kyori.adventure.text.format.NamedTextColor;
import net.kyori.adventure.text.format.TextDecoration;
import net.kyori.adventure.title.Title;
import net.kyori.adventure.text.minimessage.MiniMessage;
import org.bukkit.Bukkit;
import org.bukkit.Material;
import org.bukkit.Sound;
import org.bukkit.boss.BarColor;
import org.bukkit.boss.BarStyle;
import org.bukkit.boss.BossBar;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.event.EventHandler;
import org.bukkit.event.Listener;
import org.bukkit.event.player.PlayerJoinEvent;
import org.bukkit.inventory.ItemStack;
import org.bukkit.scheduler.BukkitTask;

final class PollManager implements Listener {
  private static final Pattern GIVE_COMMAND =
      Pattern.compile("(?i)^(give\\s+\\S+\\s+\\S+\\s+)(\\d+)\\s*$");
  private static final Pattern EFFECT_COMMAND =
      Pattern.compile("(?i)^(effect\\s+give\\s+\\S+\\s+\\S+\\s+)(\\d+)(\\s+.*)?$");
  private final StreamPollPlugin plugin;
  private final PollApiClient apiClient;
  private final MiniMessage miniMessage = MiniMessage.miniMessage();
  private ActivePoll activePoll;
  private boolean startPending;
  private boolean automaticPollEnabled;
  private BukkitTask automaticPollTask;
  private long lastStatusWarningAt;

  PollManager(StreamPollPlugin plugin, PollApiClient apiClient) {
    this.plugin = plugin;
    this.apiClient = apiClient;
  }

  void startPoll(CommandSender initiator, Player target, PollOption optionA, PollOption optionB) {
    startPoll(initiator, target, optionA, optionB, false);
  }

  private void startPoll(CommandSender initiator, Player target, PollOption optionA, PollOption optionB,
                         boolean automatic) {
    if (startPending) {
      if (!automatic) plugin.sendMessage(initiator, "Ya se está iniciando una encuesta.", NamedTextColor.YELLOW);
      return;
    }
    startPending = true;
    if (!automatic) plugin.sendMessage(initiator, "Conectando con la página...", NamedTextColor.AQUA);
    apiClient.startPoll(optionA, optionB, plugin.getDurationSeconds(), target.getName(),
        poll -> runOnMainThread(() -> {
          startPending = false;
          if (automatic && !automaticPollEnabled) {
            apiClient.stopPoll(poll.id, ignored -> {}, error ->
                plugin.getLogger().warning("No se pudo cancelar la encuesta automática " + poll.id + ": " + error));
            return;
          }
          if (!"active".equalsIgnoreCase(poll.status)) {
            plugin.sendMessage(initiator, "La página no creó una encuesta activa.", NamedTextColor.RED);
            return;
          }
          clearLocalPoll();
          beginLocalPoll(poll, target.getName(), optionA, optionB);
          if (!automatic) plugin.sendMessage(initiator, "Encuesta iniciada (ID " + poll.id + ").", NamedTextColor.GREEN);
        }),
        error -> runOnMainThread(() -> {
          startPending = false;
          if (!automatic) plugin.sendMessage(initiator, "No se pudo iniciar: " + error, NamedTextColor.RED);
          plugin.getLogger().warning("No se pudo iniciar la encuesta: " + error);
        }));
  }

  void stopPoll(CommandSender sender) {
    boolean wasAutomatic = automaticPollEnabled;
    stopAutomaticPoll();
    ActivePoll poll = activePoll;
    if (poll == null) {
      plugin.sendMessage(sender, wasAutomatic
          ? "Modo automático desactivado; no había una encuesta activa."
          : "No hay una encuesta activa.", NamedTextColor.YELLOW);
      return;
    }
    plugin.sendMessage(sender, "Deteniendo la encuesta...", NamedTextColor.AQUA);
    apiClient.stopPoll(poll.id,
        response -> runOnMainThread(() -> {
          if (activePoll != poll) return;
          clearLocalPoll();
          plugin.sendMessage(sender, "Encuesta detenida.", NamedTextColor.GREEN);
          broadcast(Component.text("La votación fue cancelada por un administrador.", NamedTextColor.GRAY));
        }),
        error -> runOnMainThread(() -> {
          plugin.sendMessage(sender, "No se pudo detener: " + error, NamedTextColor.RED);
          plugin.getLogger().warning("No se pudo detener la encuesta " + poll.id + ": " + error);
        }));
  }

  void clearDashboard(CommandSender sender) {
    plugin.sendMessage(sender, "Reiniciando caos y limpiando historial...", NamedTextColor.AQUA);
    apiClient.resetDashboard(
        () -> runOnMainThread(() ->
            plugin.sendMessage(sender, "Panel limpio: caos en 0 e historial borrado.", NamedTextColor.GREEN)),
        error -> runOnMainThread(() -> {
          plugin.sendMessage(sender, "No se pudo limpiar el panel: " + error, NamedTextColor.RED);
          plugin.getLogger().warning("No se pudo limpiar el panel web: " + error);
        }));
  }

  void startAutoPoll(CommandSender sender, boolean notify) {
    if (automaticPollEnabled) {
      if (notify) plugin.sendMessage(sender, "El modo automático ya está activo.", NamedTextColor.YELLOW);
      return;
    }
    automaticPollEnabled = true;
    scheduleAutomaticPoll();
    if (notify) {
      plugin.sendMessage(sender, "Modo automático activado; habrá una encuesta cada "
          + plugin.getAutoPollIntervalMinutes() + " minutos.", NamedTextColor.GREEN);
    }
  }

  void refreshAutomaticSchedule() {
    if (automaticPollEnabled) scheduleAutomaticPoll();
  }

  private void scheduleAutomaticPoll() {
    if (automaticPollTask != null) automaticPollTask.cancel();
    long intervalTicks = plugin.getAutoPollIntervalMinutes() * 60L * 20L;
    automaticPollTask = Bukkit.getScheduler().runTaskTimer(plugin, this::startAutomaticPollIfReady, 0L, intervalTicks);
  }

  private void startAutomaticPollIfReady() {
    if (!automaticPollEnabled || activePoll != null || startPending) return;
    List<Player> onlinePlayers = new ArrayList<>(Bukkit.getOnlinePlayers());
    if (onlinePlayers.isEmpty() || plugin.getOptions().size() < 2) return;

    Collections.shuffle(onlinePlayers);
    List<PollOption> options = plugin.getOptions();
    int first = java.util.concurrent.ThreadLocalRandom.current().nextInt(options.size());
    int second = java.util.concurrent.ThreadLocalRandom.current().nextInt(options.size() - 1);
    if (second >= first) second++;
    startPoll(Bukkit.getConsoleSender(), onlinePlayers.getFirst(), options.get(first), options.get(second), true);
  }

  private void stopAutomaticPoll() {
    automaticPollEnabled = false;
    if (automaticPollTask != null) {
      automaticPollTask.cancel();
      automaticPollTask = null;
    }
  }

  @EventHandler
  public void onPlayerJoin(PlayerJoinEvent event) {
    if (activePoll != null) activePoll.bossBar.addPlayer(event.getPlayer());
  }

  void shutdown() {
    stopAutomaticPoll();
    clearLocalPoll();
  }

  private void beginLocalPoll(PollApiClient.ApiPoll poll, String targetPlayer,
                              PollOption optionA, PollOption optionB) {
    Instant endsAt;
    try {
      endsAt = Instant.parse(poll.endsAt);
    } catch (RuntimeException exception) {
      plugin.getLogger().severe("La API devolvió ends_at inválido; se canceló el seguimiento local.");
      return;
    }

    ActivePoll state = new ActivePoll(
        poll.id,
        endsAt,
        targetPlayer,
        optionA,
        optionB,
        poll.doubleEvent,
        poll.votesA,
        poll.votesB
    );
    state.bossBar = Bukkit.createBossBar("", BarColor.PURPLE, BarStyle.SEGMENTED_10);
    state.bossBar.setVisible(true);
    for (Player player : Bukkit.getOnlinePlayers()) state.bossBar.addPlayer(player);
    activePoll = state;

    broadcastPoll(state);
    updateBossBar(state);
    long intervalTicks = plugin.getStatusPollIntervalSeconds() * 20L;
    state.visualTask = Bukkit.getScheduler().runTaskTimer(plugin, () -> updateBossBar(state), 0L, 20L);
    state.statusTask = Bukkit.getScheduler().runTaskTimer(plugin, () -> requestStatus(state), intervalTicks, intervalTicks);
  }

  private void broadcastPoll(ActivePoll poll) {
    Component heading = miniMessage.deserialize("<gradient:#7dd3fc:#a7f3d0><bold>¿QUÉ PREFIERES?</bold></gradient>");
    Component choices = Component.text()
        .append(Component.text("A: ", NamedTextColor.LIGHT_PURPLE))
        .append(Component.text(poll.optionA.title(), NamedTextColor.WHITE))
        .append(Component.text("   VS   ", NamedTextColor.DARK_GRAY))
        .append(Component.text("B: ", NamedTextColor.AQUA))
        .append(Component.text(poll.optionB.title(), NamedTextColor.WHITE))
        .build();
    Component target = Component.text("Objetivo: " + poll.targetPlayer, NamedTextColor.GRAY);
    Component link = Component.text("ABRIR LA ENCUESTA", NamedTextColor.AQUA)
        .decorate(TextDecoration.BOLD)
        .clickEvent(ClickEvent.openUrl(plugin.getWebsiteUrl()));
    Component message = Component.text()
        .append(heading)
        .append(Component.newline())
        .append(choices)
        .append(Component.newline())
        .append(target)
        .append(Component.newline())
        .append(link)
        .decoration(TextDecoration.ITALIC, false)
        .build();
    broadcast(message);
    playSound(Sound.ENTITY_EXPERIENCE_ORB_PICKUP);
  }

  private void requestStatus(ActivePoll poll) {
    if (activePoll != poll || !poll.statusRequestInFlight.compareAndSet(false, true)) return;
    apiClient.getPollStatus(poll.id,
        response -> runOnMainThread(() -> {
          if (activePoll != poll) return;
          poll.statusRequestInFlight.set(false);
          PollApiClient.ApiPoll current = response == null ? null : response.poll;
          if (current == null || !poll.id.equals(current.id)) return;
          poll.votesA = current.votesA;
          poll.votesB = current.votesB;
          updateBossBar(poll);
          if ("completed".equalsIgnoreCase(current.status)) {
            finishPoll(poll, current);
          } else if ("closed".equalsIgnoreCase(current.status)) {
            clearLocalPoll();
            broadcast(Component.text("La votación fue cerrada.", NamedTextColor.GRAY));
          }
        }),
        error -> runOnMainThread(() -> {
          if (activePoll != poll) return;
          poll.statusRequestInFlight.set(false);
          long now = System.currentTimeMillis();
          if (now - lastStatusWarningAt >= 30_000) {
            lastStatusWarningAt = now;
            plugin.getLogger().warning("No se pudo actualizar la encuesta " + poll.id + ": " + error);
          }
        }));
  }

  private void finishPoll(ActivePoll poll, PollApiClient.ApiPoll result) {
    if (activePoll != poll) return;
    PollOption winner;
    if ("A".equalsIgnoreCase(result.winner)) {
      winner = poll.optionA;
    } else if ("B".equalsIgnoreCase(result.winner)) {
      winner = poll.optionB;
    } else {
      plugin.getLogger().severe("La encuesta " + poll.id + " se completó sin ganador.");
      clearLocalPoll();
      return;
    }

    clearLocalPoll();
    String resultTitle = poll.doubleEvent ? winner.title() + " x2" : winner.title();
    Component title = Component.text(resultTitle, NamedTextColor.WHITE).decorate(TextDecoration.BOLD);
    Component subtitle = Component.text(
        poll.doubleEvent ? "¡EVENTO DOBLE!" : "Ganó la opción " + result.winner + (result.tieBreak ? " · desempate" : ""),
        poll.doubleEvent ? NamedTextColor.LIGHT_PURPLE : NamedTextColor.AQUA
    );
    Title.Times times = Title.Times.times(Duration.ofMillis(250), Duration.ofSeconds(4), Duration.ofMillis(750));
    for (Player player : Bukkit.getOnlinePlayers()) player.showTitle(Title.title(title, subtitle, times));

    boolean punishment = winner.outcome() == PollOption.Outcome.PUNISHMENT;
    playSound(punishment ? Sound.ENTITY_WITHER_SPAWN : Sound.UI_TOAST_CHALLENGE_COMPLETE);

    Player target = Bukkit.getPlayerExact(poll.targetPlayer);
    if (target == null) {
      plugin.getLogger().warning("No se aplicaron los efectos de " + resultTitle + ": " + poll.targetPlayer + " ya no está conectado.");
      broadcast(Component.text("El objetivo se desconectó; no se aplicaron los efectos.", NamedTextColor.RED));
      return;
    }
    runCommands(target, winner, poll.doubleEvent);
    broadcast(Component.text("Resultado: " + resultTitle + " → " + target.getName(), NamedTextColor.GREEN)
        .decoration(TextDecoration.ITALIC, false));
  }

  private void runCommands(Player target, PollOption option, boolean doubleIntensity) {
    for (String configuredCommand : option.commands()) {
      String command = replacePlaceholders(configuredCommand, target);
      if (command.regionMatches(true, 0, "streampoll:", 0, "streampoll:".length())) {
        runBuiltInAction(command.substring("streampoll:".length()).toLowerCase(Locale.ROOT), target, option.id());
      } else if (doubleIntensity) {
        String scaledCommand = scaleDoubleCommand(command);
        if (scaledCommand != null) {
          dispatchCommand(scaledCommand, option.id());
        } else {
          dispatchCommand(command, option.id());
          dispatchCommand(command, option.id());
        }
      } else {
        dispatchCommand(command, option.id());
      }
    }
  }

  static String scaleDoubleCommand(String command) {
    Matcher giveMatcher = GIVE_COMMAND.matcher(command);
    Matcher effectMatcher = EFFECT_COMMAND.matcher(command);
    Matcher matcher = giveMatcher.matches() ? giveMatcher : effectMatcher.matches() ? effectMatcher : null;
    if (matcher == null) return null;

    try {
      int value = Integer.parseInt(matcher.group(2));
      String suffix = matcher.groupCount() >= 3 && matcher.group(3) != null ? matcher.group(3) : "";
      return matcher.group(1) + (value > Integer.MAX_VALUE / 2 ? Integer.MAX_VALUE : value * 2) + suffix;
    } catch (NumberFormatException exception) {
      return null;
    }
  }

  private void dispatchCommand(String command, String optionId) {
    if (!Bukkit.dispatchCommand(Bukkit.getConsoleSender(), command)) {
      plugin.getLogger().warning("El comando de la opción '" + optionId + "' no se pudo ejecutar: " + command);
    }
  }

  private String replacePlaceholders(String command, Player target) {
    var location = target.getLocation();
    return command
        .replace("%player%", target.getName())
        .replace("%world%", target.getWorld().getName())
        .replace("%x%", String.format(Locale.ROOT, "%.2f", location.getX()))
        .replace("%y%", String.format(Locale.ROOT, "%.2f", location.getY()))
        .replace("%z%", String.format(Locale.ROOT, "%.2f", location.getZ()));
  }

  private void runBuiltInAction(String action, Player target, String optionId) {
    switch (action) {
      case "shuffle_inventory" -> {
        ItemStack[] contents = target.getInventory().getStorageContents();
        List<ItemStack> shuffled = new ArrayList<>(Arrays.asList(contents));
        Collections.shuffle(shuffled);
        target.getInventory().setStorageContents(shuffled.toArray(ItemStack[]::new));
        plugin.sendMessage(target, "Tu inventario cambió de lugar.", NamedTextColor.LIGHT_PURPLE);
      }
      case "drop_main_hand" -> {
        ItemStack heldItem = target.getInventory().getItemInMainHand();
        if (heldItem.getType() != Material.AIR) {
          ItemStack droppedItem = heldItem.clone();
          target.getInventory().setItemInMainHand(new ItemStack(Material.AIR));
          target.getWorld().dropItemNaturally(target.getLocation(), droppedItem)
              .setPickupDelay(plugin.getDropPickupDelaySeconds() * 20);
        }
      }
      default -> plugin.getLogger().warning("Acción interna desconocida en '" + optionId + "': " + action);
    }
  }

  private void updateBossBar(ActivePoll poll) {
    if (activePoll != poll) return;
    long totalVotes = (long) poll.votesA + poll.votesB;
    int percentageA = totalVotes == 0 ? 50 : (int) Math.round(poll.votesA * 100.0 / totalVotes);
    int percentageB = 100 - percentageA;
    long seconds = Math.max(0, Duration.between(Instant.now(), poll.endsAt).getSeconds());
    long totalSeconds = Math.max(1, plugin.getDurationSeconds());
    double progress = Math.max(0.0, Math.min(1.0, seconds / (double) totalSeconds));
    poll.bossBar.setProgress(progress);
    poll.bossBar.setTitle("§5A " + percentageA + "%  §dVS  §bB " + percentageB + "%  §8|  §f"
        + String.format(Locale.ROOT, "%02d:%02d", seconds / 60, seconds % 60));
  }

  private void clearLocalPoll() {
    ActivePoll previous = activePoll;
    activePoll = null;
    if (previous == null) return;
    if (previous.visualTask != null) previous.visualTask.cancel();
    if (previous.statusTask != null) previous.statusTask.cancel();
    previous.bossBar.removeAll();
    previous.bossBar.setVisible(false);
  }

  private void broadcast(Component message) {
    Component brandedMessage = plugin.prefixMessage(message);
    for (Player player : Bukkit.getOnlinePlayers()) player.sendMessage(brandedMessage);
    Bukkit.getConsoleSender().sendMessage(brandedMessage);
  }

  private void playSound(Sound sound) {
    for (Player player : Bukkit.getOnlinePlayers()) player.playSound(player.getLocation(), sound, 1.0f, 1.0f);
  }

  private void runOnMainThread(Runnable task) {
    if (plugin.isEnabled()) Bukkit.getScheduler().runTask(plugin, task);
  }

  private static final class ActivePoll {
    private final String id;
    private final Instant endsAt;
    private final String targetPlayer;
    private final PollOption optionA;
    private final PollOption optionB;
    private final boolean doubleEvent;
    private final AtomicBoolean statusRequestInFlight = new AtomicBoolean();
    private BossBar bossBar;
    private BukkitTask visualTask;
    private BukkitTask statusTask;
    private int votesA;
    private int votesB;

    private ActivePoll(String id, Instant endsAt, String targetPlayer, PollOption optionA, PollOption optionB,
                       boolean doubleEvent, int votesA, int votesB) {
      this.id = id;
      this.endsAt = endsAt;
      this.targetPlayer = targetPlayer;
      this.optionA = optionA;
      this.optionB = optionB;
      this.doubleEvent = doubleEvent;
      this.votesA = votesA;
      this.votesB = votesB;
    }
  }
}
