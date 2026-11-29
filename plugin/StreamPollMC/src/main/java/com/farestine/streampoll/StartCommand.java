package com.farestine.streampoll;

import java.util.ArrayList;
import java.util.List;
import java.util.Locale;
import java.util.concurrent.ThreadLocalRandom;
import org.bukkit.Bukkit;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.bukkit.entity.Player;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

final class StartCommand implements TabExecutor {
  private final StreamPollPlugin plugin;

  StartCommand(StreamPollPlugin plugin) {
    this.plugin = plugin;
  }

  @Override
  public boolean onCommand(@NotNull CommandSender sender, @NotNull Command command, @NotNull String label,
                           @NotNull String[] args) {
    if (!sender.hasPermission("streampoll.admin")) {
      sender.sendMessage("No tienes permiso para usar este comando.");
      return true;
    }
    if (plugin.getOptions().size() < 2) {
      sender.sendMessage("StreamPollMC necesita al menos dos opciones válidas en config.yml.");
      return true;
    }

    if (args.length > 0 && args[0].toLowerCase(Locale.ROOT).startsWith("category:")) {
      return startRandom(sender, args, args[0].substring("category:".length()), 1);
    }
    if (args.length > 0 && args[0].equalsIgnoreCase("category")) {
      if (args.length < 2) {
        sender.sendMessage("Uso: /start category:<CHAOS|BUFF|TROLL|MOB> [jugador]");
        return true;
      }
      return startRandom(sender, args, args[1], 2);
    }
    if (args.length == 0) {
      return startRandom(sender, args, null, 0);
    }
    if (args.length == 1) {
      return startRandom(sender, args, null, 0);
    }
    if (args.length == 2 || args.length == 3) {
      PollOption optionA = findOption(args[0]);
      PollOption optionB = findOption(args[1]);
      if (optionA == null || optionB == null) {
        sender.sendMessage("Opción desconocida. Usa /start para ver opciones al autocompletar.");
        return true;
      }
      if (optionA.id().equalsIgnoreCase(optionB.id())) {
        sender.sendMessage("El duelo necesita dos opciones distintas.");
        return true;
      }
      Player target = resolveTarget(sender, args.length == 3 ? args[2] : null);
      if (target == null) return true;
      plugin.getPollManager().startPoll(sender, target, optionA, optionB);
      return true;
    }

    sender.sendMessage("Uso: /start [jugador] | /start category:<categoría> [jugador] | /start <idA> <idB> [jugador]");
    return true;
  }

  private boolean startRandom(CommandSender sender, String[] args, String categoryName, int targetIndex) {
    List<PollOption> candidates = plugin.getOptions();
    if (categoryName != null && !categoryName.isBlank()) {
      PollOption.Category category;
      try {
        category = PollOption.Category.valueOf(categoryName.toUpperCase(Locale.ROOT));
      } catch (IllegalArgumentException exception) {
        sender.sendMessage("Categoría inválida. Usa CHAOS, BUFF, TROLL o MOB.");
        return true;
      }
      candidates = candidates.stream().filter(option -> option.category() == category).toList();
    }
    if (candidates.size() < 2) {
      sender.sendMessage("Esa categoría necesita al menos dos opciones configuradas.");
      return true;
    }

    Player target = resolveTarget(sender, targetIndex < args.length ? args[targetIndex] : null);
    if (target == null) return true;

    int first = ThreadLocalRandom.current().nextInt(candidates.size());
    int second = ThreadLocalRandom.current().nextInt(candidates.size() - 1);
    if (second >= first) second++;
    plugin.getPollManager().startPoll(sender, target, candidates.get(first), candidates.get(second));
    return true;
  }

  private Player resolveTarget(CommandSender sender, String requestedName) {
    if (requestedName != null && !requestedName.isBlank()) {
      Player target = Bukkit.getPlayerExact(requestedName);
      if (target == null) sender.sendMessage("El jugador '" + requestedName + "' debe estar conectado.");
      return target;
    }
    if (sender instanceof Player player) return player;
    sender.sendMessage("Desde consola, especifica un jugador conectado.");
    return null;
  }

  private PollOption findOption(String id) {
    return plugin.getOptions().stream()
        .filter(option -> option.id().equalsIgnoreCase(id))
        .findFirst()
        .orElse(null);
  }

  @Override
  public @Nullable List<String> onTabComplete(@NotNull CommandSender sender, @NotNull Command command,
                                               @NotNull String alias, @NotNull String[] args) {
    if (args.length == 1) {
      List<String> suggestions = new ArrayList<>();
      for (Player player : Bukkit.getOnlinePlayers()) suggestions.add(player.getName());
      for (PollOption option : plugin.getOptions()) suggestions.add(option.id());
      for (PollOption.Category category : PollOption.Category.values()) {
        suggestions.add("category:" + category.name());
      }
      return filter(suggestions, args[0]);
    }
    if (args.length == 2 && args[0].equalsIgnoreCase("category")) {
      return filter(List.of("CHAOS", "BUFF", "TROLL", "MOB"), args[1]);
    }
    if (args.length == 2) {
      return filter(plugin.getOptions().stream().map(PollOption::id).toList(), args[1]);
    }
    if (args.length == 3 && args[0].equalsIgnoreCase("category")) {
      return filter(Bukkit.getOnlinePlayers().stream().map(Player::getName).toList(), args[2]);
    }
    if (args.length == 3) {
      return filter(Bukkit.getOnlinePlayers().stream().map(Player::getName).toList(), args[2]);
    }
    return List.of();
  }

  private List<String> filter(List<String> values, String prefix) {
    return values.stream().filter(value -> value.regionMatches(true, 0, prefix, 0, prefix.length())).toList();
  }
}
