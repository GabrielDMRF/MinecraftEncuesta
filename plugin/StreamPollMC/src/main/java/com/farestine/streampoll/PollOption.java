package com.farestine.streampoll;

import java.util.List;
import org.bukkit.configuration.ConfigurationSection;

public record PollOption(
    String id,
    String title,
    String description,
    String difficulty,
    Category category,
    Outcome outcome,
    List<String> commands
) {
  public PollOption {
    commands = List.copyOf(commands);
  }

  static PollOption fromConfig(String id, ConfigurationSection section) {
    return new PollOption(
        id,
        section.getString("title", id),
        section.getString("description", ""),
        section.getString("difficulty", section.getString("category", "Evento")),
        Category.valueOf(section.getString("category", "CHAOS").toUpperCase()),
        Outcome.valueOf(section.getString("outcome", "PUNISHMENT").toUpperCase()),
        section.getStringList("commands")
    );
  }

  public enum Category {
    CHAOS,
    BUFF,
    TROLL,
    MOB
  }

  public enum Outcome {
    HELP,
    PUNISHMENT
  }
}
