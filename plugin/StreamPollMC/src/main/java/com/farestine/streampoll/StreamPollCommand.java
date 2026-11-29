package com.farestine.streampoll;

import java.util.List;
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
      sender.sendMessage("No tienes permiso para usar este comando.");
      return true;
    }
    if (args.length != 1) {
      sender.sendMessage("Uso: /streampoll <start|stop|reload>");
      return true;
    }
    switch (args[0].toLowerCase()) {
      case "reload" -> {
        plugin.reloadSettings();
        plugin.getPollManager().refreshAutomaticSchedule();
        sender.sendMessage("StreamPollMC: configuración recargada. Opciones válidas: " + plugin.getOptions().size());
      }
      case "start" -> plugin.getPollManager().startAutoPoll(sender, true);
      case "stop" -> plugin.getPollManager().stopPoll(sender);
      default -> sender.sendMessage("Uso: /streampoll <start|stop|reload>");
    }
    return true;
  }

  @Override
  public @Nullable List<String> onTabComplete(@NotNull CommandSender sender, @NotNull Command command,
                                               @NotNull String alias, @NotNull String[] args) {
    if (args.length != 1) return List.of();
    return List.of("start", "stop", "reload").stream()
        .filter(value -> value.startsWith(args[0].toLowerCase()))
        .toList();
  }
}
