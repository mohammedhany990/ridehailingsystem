package com.ridehailing.paymentservice.repository;

import com.ridehailing.paymentservice.entity.AppSetting;
import org.springframework.data.jpa.repository.JpaRepository;

public interface AppSettingRepository extends JpaRepository<AppSetting, String> {
}
