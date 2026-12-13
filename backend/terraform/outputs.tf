output "uuid" {
  description = "UUID виртуальной машины в ZStack. Пусто, если заказ не про машину."
  value       = one(zstack_instance.service[*].uuid)
}

output "ips" {
  description = "Адреса, которые облако выдало сетевым интерфейсам."
  value       = flatten([for vm in zstack_instance.service : [for nic in vm.vm_nics : nic.ip]])
}

output "state" {
  description = "Питание, которое описывает модуль: Running или Stopped. Пусто без машины."
  value       = one(zstack_instance_state.service[*].state)
}

output "ceph_volume_uuid" {
  description = "UUID тома Ceph, если ceph_gib больше нуля."
  value       = one(zstack_volume.ceph[*].uuid)
}

output "database_volume_uuid" {
  description = "UUID тома базы, если database_gib больше нуля."
  value       = one(zstack_volume.database[*].uuid)
}

output "namespace" {
  description = "Заказ namespace. Пусто, если имя не задано."
  value       = one(terraform_data.namespace[*].output)
}

output "root_volume_uuid" {
  description = "UUID корневого тома. Пусто без машины."
  value       = one([for vm in zstack_instance.service : vm.root_disk.volume_uuid])
}
