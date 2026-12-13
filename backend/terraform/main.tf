locals {
  # Схема zstack_instance: memory_size в мегабайтах, диски в гигабайтах.
  # Обзор провайдера в одном комментарии пишет про байты; модуль следует схеме ресурса.
  memory_size_mb = var.memory_gib * 1024
}

resource "zstack_instance" "service" {
  count       = contains(["vm", "vm-disk"], var.service_kind) ? 1 : 0
  name        = var.name
  description = var.description
  image_uuid  = var.image_uuid
  cpu_num     = var.cpu
  memory_size = local.memory_size_mb
  strategy    = "InstantStart"
  expunge     = false

  network_interfaces = [
    {
      l3_network_uuid = var.l3_network_uuid
      default_l3      = true
    }
  ]

  root_disk = {
    size = var.disk_gib
  }

  data_disks = var.data_disk_gib > 0 ? [
    {
      size = var.data_disk_gib
    }
  ] : []
}

# Управляет только питанием. Удаление этого ресурса машину не удаляет и не останавливает.
# Удаление услуги — это удаление zstack_instance.service.
resource "zstack_instance_state" "service" {
  count            = contains(["vm", "vm-disk"], var.service_kind) ? 1 : 0
  vm_instance_uuid = zstack_instance.service[0].uuid
  state            = var.power_state
  stop_type        = "grace"
}
