package com.farestine.streampoll;

import java.util.List;
import net.kyori.adventure.text.format.NamedTextColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.command.TabExecutor;
import org.jetbrains.annotations.NotNull;
import org.jetbrains.annotations.Nullable;

final class StreamPollCommand implements TabExecutor {
  private final StreamPollPlugin plugin;

  StreamPollCommand(StreamPollPlugin plugin) {
    this.plugin = plugin;
  }

  @Override
  public boolean onCommand(@NotNull CommandSender sender, @NotNull Command command, @NotNull String label,
                           @NotNull String[] args) {
    if (!sender.hasPermission("streampoll.admin")) {
      plugin.sendMessage(sender, "No tienes permiso para usar este comando.", NamedTextColor.RED);
      return true;
    }
    if (args.length != 1) {
      plugin.sendMessage(sender, "Uso: /streampoll <start|stop|reload|clear>");
      return true;
    }
    switch (args[0].toLowerCase()) {
      case "reload" -> {
        plugin.reloadSettings();
        plugin.getPollManager().refreshAutomaticSchedule();
        plugin.sendMessage(sender, "Configuración recargada. Opciones válidas: " + plugin.getOptions().size(), NamedTextColor.GREEN);
      }
      case "start" -> plugin.getPollManager().startAutoPoll(sender, true);
      case "stop" -> plugin.getPollManager().stopPoll(sender);
      case "clear" -> plugin.getPollManager().clearDashboard(sender);
      default -> plugin.sendMessage(sender, "Uso: /streampoll <start|stop|reload|clear>");
    }
    return true;
  }

  @Override
  public @Nullable List<String> onTabComplete(@NotNull CommandSender sender, @NotNull Command command,
                                               @NotNull String alias, @NotNull String[] args) {
    if (args.length != 1) return List.of();
    return List.of("start", "stop", "reload", "clear").stream()
        .filter(value -> value.startsWith(args[0].toLowerCase()))
        .toList();
  }
}
