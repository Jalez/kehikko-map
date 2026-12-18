@UC-MAP-16
Feature: The next step, where there is nothing to draw yet
  A space with no sub-spaces, or none linked, says the next step in one line, with the host's own skill spelled the
  way the agent on the kehikko runs skills (both spellings when Kehikot does not say which agent it is).

  Scenario: A space with no sub-spaces says how to plan them
    Given Root holds "Build"
    When the person is looking at the Map of "Build"
    Then the Map says "Build has no sub-spaces yet. Ask an agent to plan them with /kehikko-spaces (or $kehikko-spaces)."

  Scenario: Sub-spaces with no links say how to link them, for the agent on the kehikko
    Given Root holds "Design, Build"
    And the agent on the kehikko is "Codex", which runs skills with "$"
    When the person is looking at the Map of Root
    Then the Map says "No links yet. Drag from one space to another to link them, or ask Codex to order them with $kehikko-spaces."
