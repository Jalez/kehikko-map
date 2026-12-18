@UC-MAP-14
Feature: A space's summary
  A space says what it provides in at most ten words. The person writes it from its node.

  Scenario: The person writes a space's summary
    Given Root holds "Checkout"
    When the person is looking at the Map of Root
    And the person writes the summary "The pages people pay on" for "Checkout"
    Then "Checkout" shows the summary "The pages people pay on"

  Scenario: A summary too long is refused, saying the limit
    Given Root holds "Checkout"
    When the person is looking at the Map of Root
    And the person writes the summary "The pages where people choose what to buy and then pay for all of it" for "Checkout"
    Then the person is told "Not changed. A space’s summary is what the space provides, in at most 10 words; this one has 15."
