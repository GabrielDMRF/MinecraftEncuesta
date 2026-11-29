package com.farestine.streampoll;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNull;

import org.junit.jupiter.api.Test;

class PollManagerTest {
  @Test
  void doublesItemQuantity() {
    assertEquals("give Steve minecraft:diamond 10",
        PollManager.scaleDoubleCommand("give Steve minecraft:diamond 5"));
  }

  @Test
  void doublesEffectDurationAndKeepsAmplifier() {
    assertEquals("effect give Steve minecraft:speed 40 1 true",
        PollManager.scaleDoubleCommand("effect give Steve minecraft:speed 20 1 true"));
  }

  @Test
  void leavesCommandsForRepeatedExecutionUnscaled() {
    assertNull(PollManager.scaleDoubleCommand("execute at Steve run summon minecraft:spider ~ ~ ~"));
  }
}
