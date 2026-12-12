terraform {
  required_version = ">= 1.5.0"

  required_providers {
    zstack = {
      source  = "ZStack-Robot/zstack"
      version = ">= 1.1.10"
    }
  }
}

# Ключ доступа не задаётся здесь. Провайдер читает его из окружения:
# ZSTACK_ACCESS_KEY_ID и ZSTACK_ACCESS_KEY_SECRET.
provider "zstack" {
  host = var.zstack_host
  port = var.zstack_port
}
