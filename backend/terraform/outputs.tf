output "uuid" {
  description = "UUID виртуальной машины в ZStack."
  value       = zstack_instance.service.uuid
}

output "ips" {
  description = "Адреса, которые облако выдало сетевым интерфейсам."
  value       = [for nic in zstack_instance.service.vm_nics : nic.ip]
}

output "state" {
  description = "Питание, которое описывает модуль: Running или Stopped."
  value       = zstack_instance_state.service.state
}

output "root_volume_uuid" {
  description = "UUID корневого тома."
  value       = zstack_instance.service.root_disk.volume_uuid
}
